import { WORKLET_CODE } from "./workletCode";
import { scaleMask, type Params } from "./presets";

export interface PitchFrame {
  t: number;
  m: number;
  out: number;
  note: number;
}

export type SourceKind = "none" | "mic" | "demo" | "file";

const dbToGain = (db: number) => Math.pow(10, db / 20);

function makeDriveCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(n) as Float32Array<ArrayBuffer>;
  const k = 3;
  const bias = 0.08;
  const norm = Math.tanh(k * (1 + bias)) - Math.tanh(k * bias);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = (Math.tanh(k * (x + bias)) - Math.tanh(k * bias)) / norm;
  }
  return curve;
}

function buildImpulse(ctx: AudioContext, decay: number, preMs: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const pre = Math.floor((preMs / 1000) * sr);
  const tail = Math.floor(sr * Math.min(decay * 1.2, 9));
  const len = pre + tail;
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < tail; i++) {
      const t = i / sr;
      const env = Math.exp((-6.9 * t) / decay) * Math.min(1, t / 0.012);
      const noise = Math.random() * 2 - 1;
      // со временем хвост темнеет — как в реальных залах
      const a = 0.85 * Math.exp(-t / (decay * 0.35)) + 0.12;
      lp += (noise - lp) * a;
      data[pre + i] = lp * env;
    }
  }
  return buf;
}

function encodeWav(buffer: AudioBuffer): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const length = buffer.length;
  const sr = buffer.sampleRate;
  const bytes = 44 + length * numCh * 2;
  const ab = new ArrayBuffer(bytes);
  const view = new DataView(ab);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, length * numCh * 2, true);
  const chans: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

export class TuneEngine {
  ctx: AudioContext | null = null;
  ready = false;
  history: PitchFrame[] = [];
  params: Params | null = null;
  source: SourceKind = "none";
  power = true;
  monitor = true;
  hasFile = false;
  fileName = "";
  hasBeat = false;
  beatName = "";
  beatPlaying = false;
  sampleRate = 48000;

  private initPromise: Promise<void> | null = null;
  private g!: {
    inGain: GainNode;
    hpf: BiquadFilterNode;
    tune: AudioWorkletNode;
    eqLow: BiquadFilterNode;
    eqMud: BiquadFilterNode;
    eqMid: BiquadFilterNode;
    eqPres: BiquadFilterNode;
    eqAir: BiquadFilterNode;
    deEss: BiquadFilterNode;
    driveIn: GainNode;
    driveWet: GainNode;
    driveDry: GainNode;
    comp: DynamicsCompressorNode;
    makeup: GainNode;
    fxGate: GainNode;
    rawGate: GainNode;
    chorusGain: GainNode;
    dIn: GainNode;
    dHP: BiquadFilterNode;
    dLP: BiquadFilterNode;
    dA: DelayNode;
    dB: DelayNode;
    dFb: GainNode;
    dOut: GainNode;
    conv: ConvolverNode;
    revDamp: BiquadFilterNode;
    revOut: GainNode;
    outGain: GainNode;
    monitorGain: GainNode;
    beatGain: GainNode;
    inAn: AnalyserNode;
    outAn: AnalyserNode;
    recDest: MediaStreamAudioDestinationNode;
  };

  private inBuf = new Float32Array(1024);
  private outBuf = new Float32Array(1024);
  private irKey = "";
  private irTimer: number | null = null;

  // источники
  private micStream: MediaStream | null = null;
  private micNode: MediaStreamAudioSourceNode | null = null;
  private fileBuffer: AudioBuffer | null = null;
  private fileSrc: AudioBufferSourceNode | null = null;
  private demoCleanup: (() => void) | null = null;
  private beatBuffer: AudioBuffer | null = null;
  private beatSrc: AudioBufferSourceNode | null = null;
  private beatVol = 0.7;

  // запись
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private recStart = 0;

  async init(): Promise<void> {
    if (!this.initPromise) this.initPromise = this.build();
    await this.initPromise;
    if (this.ctx && this.ctx.state !== "running") {
      try {
        await this.ctx.resume();
      } catch {
        /* ignore */
      }
    }
  }

  private async build() {
    const Ctor: typeof AudioContext =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor({ latencyHint: "interactive" });
    this.ctx = ctx;
    this.sampleRate = ctx.sampleRate;

    const blob = new Blob([WORKLET_CODE], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }

    const bq = (type: BiquadFilterType, f: number, q = 0.707, gain = 0) => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.gain.value = gain;
      return b;
    };
    const gn = (v = 1) => {
      const x = ctx.createGain();
      x.gain.value = v;
      return x;
    };

    const inGain = gn(1);
    const hpf = bq("highpass", 100, 0.707);
    const tune = new AudioWorkletNode(ctx, "tune-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 1,
      channelCountMode: "explicit",
    });
    tune.port.onmessage = (e: MessageEvent) => {
      const d = e.data;
      if (d && d.type === "pitch") {
        this.history.push({ t: performance.now(), m: d.m, out: d.out, note: d.note });
        if (this.history.length > 700) this.history.splice(0, this.history.length - 700);
      }
    };

    const eqLow = bq("lowshelf", 120, 0.707);
    const eqMud = bq("peaking", 300, 1.0);
    const eqMid = bq("peaking", 1500, 0.8);
    const eqPres = bq("peaking", 4000, 0.9);
    const eqAir = bq("highshelf", 10000, 0.707);
    const deEss = bq("peaking", 7000, 2.5);

    const driveIn = gn(1);
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDriveCurve();
    shaper.oversample = "4x";
    const driveLP = bq("lowpass", 9000, 0.707);
    const driveWet = gn(0);
    const driveDry = gn(1);
    const tone = gn(1);

    const comp = ctx.createDynamicsCompressor();
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    comp.knee.value = 6;
    const makeup = gn(1);
    const fxGate = gn(1);
    const rawGate = gn(0);

    const fxBus = gn(1);
    const master = gn(1);

    // Хорус (стерео, 2 модулируемые линии)
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    const cdL = ctx.createDelay(0.1);
    const cdR = ctx.createDelay(0.1);
    cdL.delayTime.value = 0.018;
    cdR.delayTime.value = 0.025;
    const lfoL = ctx.createOscillator();
    const lfoR = ctx.createOscillator();
    lfoL.frequency.value = 0.55;
    lfoR.frequency.value = 0.43;
    const lfoLg = gn(0.0035);
    const lfoRg = gn(0.0045);
    lfoL.connect(lfoLg).connect(cdL.delayTime);
    lfoR.connect(lfoRg).connect(cdR.delayTime);
    lfoL.start();
    lfoR.start();
    const chorusGain = gn(0);

    // Пинг-понг дилей
    const dIn = ctx.createGain();
    dIn.channelCount = 1;
    dIn.channelCountMode = "explicit";
    const dHP = bq("highpass", 280, 0.707);
    const dLP = bq("lowpass", 5500, 0.707);
    const dA = ctx.createDelay(2);
    const dB = ctx.createDelay(2);
    const dFb = gn(0.25);
    const dOut = gn(0);
    const panA = ctx.createStereoPanner();
    const panB = ctx.createStereoPanner();
    panA.pan.value = -0.7;
    panB.pan.value = 0.7;

    // Реверб
    const conv = ctx.createConvolver();
    const revDamp = bq("lowpass", 7000, 0.707);
    const revOut = gn(0);

    // Выход
    const outGain = gn(1);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    const monitorGain = gn(1);
    const beatGain = gn(this.beatVol);
    const recDest = ctx.createMediaStreamDestination();
    const inAn = ctx.createAnalyser();
    inAn.fftSize = 1024;
    const outAn = ctx.createAnalyser();
    outAn.fftSize = 1024;

    // Коммутация: вход
    inGain.connect(hpf);
    inGain.connect(inAn);
    inGain.connect(rawGate);
    rawGate.connect(master);
    hpf.connect(tune);
    tune.connect(eqLow);
    eqLow.connect(eqMud);
    eqMud.connect(eqMid);
    eqMid.connect(eqPres);
    eqPres.connect(eqAir);
    eqAir.connect(deEss);
    // дисторшн (параллельный)
    deEss.connect(driveDry);
    deEss.connect(driveIn);
    driveIn.connect(shaper);
    shaper.connect(driveLP);
    driveLP.connect(driveWet);
    driveDry.connect(tone);
    driveWet.connect(tone);
    tone.connect(comp);
    comp.connect(makeup);
    makeup.connect(fxGate);
    fxGate.connect(fxBus);

    // dry
    fxBus.connect(master);
    // chorus
    fxBus.connect(split);
    split.connect(cdL, 0);
    split.connect(cdR, 1);
    cdL.connect(merge, 0, 0);
    cdR.connect(merge, 0, 1);
    merge.connect(chorusGain);
    chorusGain.connect(master);
    // delay
    fxBus.connect(dIn);
    dIn.connect(dHP);
    dHP.connect(dLP);
    dLP.connect(dA);
    dA.connect(dB);
    dB.connect(dFb);
    dFb.connect(dLP);
    dA.connect(panA);
    dB.connect(panB);
    panA.connect(dOut);
    panB.connect(dOut);
    dOut.connect(master);
    // reverb
    fxBus.connect(conv);
    conv.connect(revDamp);
    revDamp.connect(revOut);
    revOut.connect(master);

    master.connect(outGain);
    outGain.connect(limiter);
    limiter.connect(outAn);
    limiter.connect(monitorGain);
    limiter.connect(recDest);
    monitorGain.connect(ctx.destination);
    beatGain.connect(monitorGain);
    beatGain.connect(recDest);

    this.g = {
      inGain, hpf, tune, eqLow, eqMud, eqMid, eqPres, eqAir, deEss, driveIn, driveWet, driveDry,
      comp, makeup, fxGate, rawGate, chorusGain, dIn, dHP, dLP, dA, dB, dFb, dOut, conv, revDamp,
      revOut, outGain, monitorGain, beatGain, inAn, outAn, recDest,
    };
    this.ready = true;
    this.setPower(this.power);
    this.setMonitor(this.monitor);
    if (this.params) this.setParams(this.params);
  }

  // ───────────── параметры ─────────────
  setParams(p: Params) {
    this.params = p;
    if (!this.ready || !this.ctx) return;
    const ctx = this.ctx;
    const g = this.g;
    const t = ctx.currentTime;
    const T = 0.03;
    const set = (a: AudioParam, v: number) => a.setTargetAtTime(v, t, T);

    set(g.inGain.gain, dbToGain(p.inGain));
    set(g.hpf.frequency, p.lowCut);
    set(g.eqLow.gain, p.eqLow);
    set(g.eqMud.gain, p.eqMud);
    set(g.eqMid.gain, p.eqMid);
    set(g.eqPres.gain, p.eqPres);
    set(g.eqAir.gain, p.eqAir);
    set(g.deEss.gain, -(p.deEss / 100) * 14);

    const dr = p.drive / 100;
    const mix = Math.min(1, dr / 0.6);
    set(g.driveIn.gain, 1 + dr * 14);
    set(g.driveWet.gain, (mix * 0.95) / (1 + dr * 2.5));
    set(g.driveDry.gain, 1 - mix * 0.85);

    const c = p.comp;
    g.comp.threshold.setTargetAtTime(-18 - c * 0.14, t, T);
    g.comp.ratio.setTargetAtTime(1.5 + c * 0.085, t, T);
    set(g.makeup.gain, dbToGain(c * 0.1));

    set(g.chorusGain.gain, (p.chorus / 100) * 0.8);

    const dt = Math.max(0.02, Math.min(1.9, p.delayTime / 1000));
    set(g.dA.delayTime, dt);
    set(g.dB.delayTime, dt);
    set(g.dFb.gain, Math.min(0.9, p.delayFb / 100));
    set(g.dLP.frequency, p.delayTone);
    set(g.dOut.gain, (p.delayMix / 100) * 0.9);

    set(g.revOut.gain, (p.revMix / 100) * 1.4);
    set(g.revDamp.frequency, p.revDamp);
    const key = p.revDecay.toFixed(2) + "|" + Math.round(p.revPre);
    if (key !== this.irKey) {
      this.irKey = key;
      const immediate = !g.conv.buffer;
      if (this.irTimer) window.clearTimeout(this.irTimer);
      const apply = () => {
        g.conv.buffer = buildImpulse(ctx, p.revDecay, p.revPre);
      };
      if (immediate) apply();
      else this.irTimer = window.setTimeout(apply, 160);
    }

    set(g.outGain.gain, dbToGain(p.out));

    const mask = scaleMask(p.key, p.scale, p.custom).map((x) => (x ? 1 : 0));
    const w = Math.max(0, Math.min(1, p.width / 100));
    g.tune.port.postMessage({
      type: "params",
      mask,
      retune: p.retune,
      amount: p.amount / 100,
      flex: p.flex / 100,
      transpose: p.transpose,
      crush: p.crush / 100,
      v1: { iv: p.h1Int, lvl: p.h1Lvl / 100, pan: -w },
      v2: { iv: p.h2Int, lvl: p.h2Lvl / 100, pan: w },
    });
  }

  setPower(on: boolean) {
    this.power = on;
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.g.fxGate.gain.setTargetAtTime(on ? 1 : 0, t, 0.015);
    this.g.rawGate.gain.setTargetAtTime(on ? 0 : 1, t, 0.015);
  }

  setMonitor(on: boolean) {
    this.monitor = on;
    if (!this.ready || !this.ctx) return;
    this.g.monitorGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  levels(): { inDb: number; outDb: number } {
    if (!this.ready) return { inDb: -90, outDb: -90 };
    const calc = (an: AnalyserNode, buf: Float32Array) => {
      an.getFloatTimeDomainData(buf as Float32Array<ArrayBuffer>);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        if (a > peak) peak = a;
      }
      return peak > 0.00003 ? 20 * Math.log10(peak) : -90;
    };
    return { inDb: calc(this.g.inAn, this.inBuf), outDb: calc(this.g.outAn, this.outBuf) };
  }

  // ───────────── источники ─────────────
  stopSource() {
    if (this.micNode) {
      try {
        this.micNode.disconnect();
      } catch {
        /* */
      }
      this.micNode = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.fileSrc) {
      try {
        this.fileSrc.stop();
        this.fileSrc.disconnect();
      } catch {
        /* */
      }
      this.fileSrc = null;
    }
    if (this.demoCleanup) {
      this.demoCleanup();
      this.demoCleanup = null;
    }
    this.source = "none";
  }

  async startMic() {
    await this.init();
    this.stopSource();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Браузер не поддерживает доступ к микрофону.");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    this.micStream = stream;
    this.micNode = this.ctx!.createMediaStreamSource(stream);
    this.micNode.connect(this.g.inGain);
    this.source = "mic";
  }

  async loadFile(file: File) {
    await this.init();
    const ab = await file.arrayBuffer();
    this.fileBuffer = await this.ctx!.decodeAudioData(ab);
    this.hasFile = true;
    this.fileName = file.name;
  }

  startFile() {
    if (!this.ready || !this.fileBuffer) return;
    this.stopSource();
    const src = this.ctx!.createBufferSource();
    src.buffer = this.fileBuffer;
    src.loop = true;
    src.connect(this.g.inGain);
    src.start();
    this.fileSrc = src;
    this.source = "file";
  }

  /** Синтетический «плохо поющий» голос — чтобы слышать эффект без микрофона. */
  startDemo() {
    if (!this.ready) return;
    this.stopSource();
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.3;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 16;
    lfo.connect(lfoG).connect(osc.detune);
    const vGain = ctx.createGain();
    vGain.gain.value = 0;
    const out = ctx.createGain();
    out.gain.value = 3;
    const formants: [number, number, number][] = [
      [780, 6, 1],
      [1180, 8, 0.55],
      [2650, 10, 0.3],
    ];
    const nodes: AudioNode[] = [osc, lfo, lfoG, vGain, out];
    osc.connect(vGain);
    formants.forEach(([f, q, gnv]) => {
      const b = ctx.createBiquadFilter();
      b.type = "bandpass";
      b.frequency.value = f;
      b.Q.value = q;
      const gg = ctx.createGain();
      gg.gain.value = gnv;
      vGain.connect(b);
      b.connect(gg);
      gg.connect(out);
      nodes.push(b, gg);
    });
    out.connect(this.g.inGain);
    osc.start();
    lfo.start();

    // мелодия в Am (A3 = 57), нарочно «фальшивим» на ±10–45 центов
    const melody = [57, 60, 62, 60, 64, 62, 60, 57, 55, 57, 60, 57, 64, 67, 64, 62, 60, 62, 60, 57];
    const durs = [0.42, 0.42, 0.84, 0.42, 0.42, 0.42, 0.42, 0.84, 0.42, 0.42, 0.42, 0.84, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 0.84];
    let idx = 0;
    let next = ctx.currentTime + 0.1;
    const schedule = () => {
      while (next < ctx.currentTime + 0.7) {
        const midi = melody[idx % melody.length];
        const dur = durs[idx % durs.length];
        const off = (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 33);
        const f = 440 * Math.pow(2, (midi - 69 + off / 100) / 12);
        osc.frequency.setTargetAtTime(f, next, 0.03);
        vGain.gain.setTargetAtTime(0.85, next, 0.015);
        vGain.gain.setTargetAtTime(0, next + dur - 0.07, 0.02);
        next += dur;
        idx++;
        if (idx % melody.length === 0) next += 0.4;
      }
    };
    schedule();
    const timer = window.setInterval(schedule, 150);
    this.demoCleanup = () => {
      window.clearInterval(timer);
      try {
        osc.stop();
        lfo.stop();
      } catch {
        /* */
      }
      nodes.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          /* */
        }
      });
    };
    this.source = "demo";
  }

  // ───────────── бит ─────────────
  async loadBeat(file: File) {
    await this.init();
    const ab = await file.arrayBuffer();
    this.beatBuffer = await this.ctx!.decodeAudioData(ab);
    this.hasBeat = true;
    this.beatName = file.name;
  }

  playBeat() {
    if (!this.ready || !this.beatBuffer) return;
    this.stopBeat();
    const src = this.ctx!.createBufferSource();
    src.buffer = this.beatBuffer;
    src.loop = true;
    src.connect(this.g.beatGain);
    src.start();
    this.beatSrc = src;
    this.beatPlaying = true;
  }

  stopBeat() {
    if (this.beatSrc) {
      try {
        this.beatSrc.stop();
        this.beatSrc.disconnect();
      } catch {
        /* */
      }
      this.beatSrc = null;
    }
    this.beatPlaying = false;
  }

  setBeatVolume(v: number) {
    this.beatVol = v;
    if (this.ready && this.ctx) this.g.beatGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  // ───────────── запись ─────────────
  get recording() {
    return !!this.recorder && this.recorder.state === "recording";
  }

  async startRecording() {
    await this.init();
    this.chunks = [];
    const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    const mime = types.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
    this.recorder = new MediaRecorder(this.g.recDest.stream, mime ? { mimeType: mime } : undefined);
    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size) this.chunks.push(e.data);
    };
    this.recorder.start(250);
    this.recStart = performance.now();
  }

  stopRecording(): Promise<{ blob: Blob; duration: number }> {
    return new Promise((resolve, reject) => {
      const rec = this.recorder;
      if (!rec) return reject(new Error("Запись не запущена"));
      rec.onstop = () => {
        const blob = new Blob(this.chunks, { type: rec.mimeType || "audio/webm" });
        resolve({ blob, duration: (performance.now() - this.recStart) / 1000 });
      };
      rec.stop();
    });
  }

  async toWav(blob: Blob): Promise<Blob> {
    await this.init();
    const ab = await blob.arrayBuffer();
    const buf = await this.ctx!.decodeAudioData(ab);
    return encodeWav(buf);
  }
}

export const engine = new TuneEngine();
