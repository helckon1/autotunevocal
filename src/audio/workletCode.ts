// AudioWorklet-процессор (в виде строки, чтобы работать из single-file сборки через Blob URL).
// Внутри НЕЛЬЗЯ использовать обратные кавычки и шаблонные подстановки.
//
// Алгоритм:
//  1. Детектор высоты тона YIN по децимированному сигналу (~12 кГц) каждые 256 семплов.
//  2. Выбор целевой ноты по маске гаммы (с гистерезисом), скорость ретюна (one-pole), Flex-допуск.
//  3. Пересинтез TD-PSOLA: питч-синхронные грейны (окно Ханна 2 периода) с корреляционным
//     уточнением меток; три независимых голоса (лид + 2 гармонии) в стерео.
//  4. Битcrusher на выходе (sample-hold + квантование).

export const WORKLET_CODE = `
function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

class TuneProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    var sr = sampleRate;
    this.sr = sr;
    this.N = 65536;
    this.M = 65535;
    this.inBuf = new Float32Array(this.N);
    this.oL = new Float32Array(this.N);
    this.oR = new Float32Array(this.N);
    this.wp = 0;
    this.rp = 0;
    this.blkN = 128;
    this.D = Math.round(0.036 * sr);

    // детектор
    this.ds = Math.max(1, Math.round(sr / 12000));
    this.dsr = sr / this.ds;
    this.dN = 8192;
    this.dM = 8191;
    this.dBuf = new Float32Array(this.dN);
    this.dwp = 0;
    this.acc = 0;
    this.accN = 0;
    this.W = Math.round(0.04 * this.dsr);
    this.tmax = Math.ceil(this.dsr / 70);
    this.tmin = Math.max(2, Math.floor(this.dsr / 1000));
    this.xs = new Float32Array(this.W + this.tmax + 4);
    this.dd = new Float32Array(this.tmax + 4);
    this.cm = new Float32Array(this.tmax + 4);

    // состояние
    this.Pin = Math.round(0.008 * sr);
    this.PinInit = false;
    this.voiced = false;
    this.hold = 0;
    this.cand = -1;
    this.med = [60, 60, 60];
    this.mi = 0;
    this.m = 60;
    this.note = 60;
    this.hasNote = false;
    this.c = 0;
    this.outMidi = 60;
    this.rms = 0;
    this.blk = 0;
    this.hc = 0;
    this.hL = 0;
    this.hR = 0;

    this.p = { mask: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], retune: 10, amount: 1, flex: 0, transpose: 0, crush: 0 };
    this.voices = [];
    for (var i = 0; i < 3; i++) {
      this.voices.push({
        iv: 0, want: i === 0 ? 1 : 0, tgt: i === 0 ? 1 : 0, g: i === 0 ? 1 : 0, pan: 0,
        sm: 0, am: 0, first: true, active: false, Pout: this.Pin
      });
    }

    var self = this;
    this.port.onmessage = function (e) {
      var d = e.data;
      if (!d || d.type !== 'params') return;
      self.p.mask = d.mask;
      self.p.retune = d.retune;
      self.p.amount = d.amount;
      self.p.flex = d.flex;
      self.p.transpose = d.transpose;
      self.p.crush = d.crush;
      self.voices[1].iv = d.v1.iv; self.voices[1].want = d.v1.lvl; self.voices[1].pan = d.v1.pan;
      self.voices[2].iv = d.v2.iv; self.voices[2].want = d.v2.lvl; self.voices[2].pan = d.v2.pan;
    };
  }

  // ---------- YIN ----------
  detect() {
    var W = this.W, tmax = this.tmax, tmin = this.tmin, xs = this.xs, total = W + tmax;
    if (this.dwp < total + 2) return 0;
    var start = this.dwp - total, e = 0, i, j, tau;
    for (i = 0; i < total; i++) {
      var v = this.dBuf[(start + i) & this.dM];
      xs[i] = v;
      if (i >= total - W) e += v * v;
    }
    this.rms = Math.sqrt(e / W);
    if (this.rms < 0.004) return 0;
    var dd = this.dd, cm = this.cm;
    dd[0] = 0;
    for (tau = 1; tau <= tmax; tau++) {
      var s = 0;
      for (j = 0; j < W; j++) { var df = xs[j] - xs[j + tau]; s += df * df; }
      dd[tau] = s;
    }
    var run = 0;
    cm[0] = 1;
    for (tau = 1; tau <= tmax; tau++) {
      run += dd[tau];
      cm[tau] = run > 0 ? dd[tau] * tau / run : 1;
    }
    var found = -1;
    tau = tmin;
    while (tau < tmax) {
      if (cm[tau] < 0.15) {
        while (tau + 1 < tmax && cm[tau + 1] < cm[tau]) tau++;
        found = tau;
        break;
      }
      tau++;
    }
    if (found < 0) {
      var mn = 1e9, mi = -1;
      for (tau = tmin; tau < tmax; tau++) { if (cm[tau] < mn) { mn = cm[tau]; mi = tau; } }
      if (mn < 0.3) found = mi; else return 0;
    }
    var t0 = found;
    if (t0 > 1 && t0 < tmax) {
      var a = cm[t0 - 1], b = cm[t0], c = cm[t0 + 1];
      var den = a - 2 * b + c;
      if (Math.abs(den) > 1e-9) t0 = t0 + 0.5 * (a - c) / den;
    }
    return t0 * this.ds;
  }

  snap(m) {
    var mask = this.p.mask, r = Math.round(m), best = null, bd = 1e9;
    for (var k = -7; k <= 7; k++) {
      var n = r + k;
      if (mask[((n % 12) + 12) % 12]) {
        var d = Math.abs(n - m);
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best === null ? m : best;
  }

  step() {
    var per = this.detect(), p = this.p, voicedPrev = this.voiced;
    var alpha = p.retune <= 0.5 ? 1 : 1 - Math.exp(-(256 / this.sr) * 1000 / p.retune);
    var ok = per > 0;
    var mid = ok ? 69 + 12 * Math.log2(this.sr / per / 440) : -1;
    if (ok && !voicedPrev) {
      // начало фонации подтверждаем двумя согласованными замерами подряд (защита от октавных выбросов)
      if (!(this.cand > 0 && Math.abs(mid - this.cand) < 1.0)) ok = false;
      this.cand = mid;
    } else if (!ok) {
      this.cand = -1;
    }
    if (ok) {
      if (!voicedPrev) { this.med[0] = mid; this.med[1] = mid; this.med[2] = mid; }
      this.med[this.mi] = mid;
      this.mi = (this.mi + 1) % 3;
      var a = this.med[0], b = this.med[1], c3 = this.med[2];
      var mv = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c3));
      this.voiced = true;
      this.hold = 4;
      if (this.PinInit && Math.abs(per / this.Pin - 1) < 0.25) this.Pin += (per - this.Pin) * 0.6;
      else this.Pin = per;
      this.PinInit = true;
      var m = mv + p.transpose;
      this.m = m;
      var nearest = this.snap(m);
      if (!this.hasNote || !voicedPrev) { this.note = nearest; this.hasNote = true; }
      else if (nearest !== this.note && Math.abs(m - nearest) + 0.12 < Math.abs(m - this.note)) this.note = nearest;
      var dev = this.note - m, ad = Math.abs(dev), tol = p.flex;
      dev = ad <= tol ? 0 : dev - (dev > 0 ? 1 : -1) * tol;
      var tgt = dev * p.amount;
      this.c += (tgt - this.c) * alpha;
      this.outMidi = m + this.c;
    } else {
      if (this.hold > 0) this.hold--; else this.voiced = false;
      this.c *= 0.97;
    }
    this.updateVoices();
  }

  updateVoices() {
    var sr = this.sr, v0 = this.voices[0];
    var lo = sr / 1500, hi = sr / 45;
    if (this.voiced) {
      v0.Pout = Math.max(lo, Math.min(hi, sr / mtof(this.outMidi)));
      for (var i = 1; i < 3; i++) {
        var v = this.voices[i];
        var hn = this.snap(this.note + v.iv);
        var hm = hn + (this.outMidi - this.note);
        v.Pout = Math.max(lo, Math.min(hi, sr / mtof(hm)));
        v.tgt = v.want;
      }
    } else {
      v0.Pout = this.Pin;
      this.voices[1].tgt = 0;
      this.voices[2].tgt = 0;
    }
  }

  // ---------- PSOLA ----------
  refine(ref, pred, P) {
    var h = (P * 0.3) | 0, R = (P * 0.25) | 0, buf = this.inBuf, M = this.M;
    if (pred + R + h >= this.wp) return pred;
    var best = -1e30, bestD = 0, d, j;
    for (d = -R; d <= R; d++) {
      var c = 0, e = 1e-9, base = pred + d;
      for (j = -h; j <= h; j += 2) {
        var a = buf[(ref + j) & M], b = buf[(base + j) & M];
        c += a * b;
        e += b * b;
      }
      var score = c / Math.sqrt(e);
      if (score > best) { best = score; bestD = d; }
    }
    return pred + bestD;
  }

  addGrain(am, sm, Pg, gl, gr) {
    var M = this.M, inB = this.inBuf, oL = this.oL, oR = this.oR, wp = this.wp;
    var ism = Math.floor(sm), frac = sm - ism, L = Math.ceil(Pg) + 1;
    for (var k = -L; k <= L; k++) {
      var pos = k - frac;
      if (pos <= -Pg || pos >= Pg) continue;
      var w = 0.5 + 0.5 * Math.cos(Math.PI * pos / Pg);
      var ip = am + pos, i0 = Math.floor(ip);
      if (i0 + 1 >= wp) continue;
      var fr = ip - i0;
      var s = inB[i0 & M] * (1 - fr) + inB[(i0 + 1) & M] * fr;
      var o = (ism + k) & M;
      oL[o] += s * w * gl;
      oR[o] += s * w * gr;
    }
  }

  generate() {
    var wp = this.wp, n = this.blkN, Pin = this.Pin;
    var Pg = Math.min(Pin, this.D / 2.8);
    for (var vi = 0; vi < 3; vi++) {
      var v = this.voices[vi];
      v.g += (v.tgt - v.g) * 0.25;
      if (v.g < 0.002 && v.tgt === 0) { v.active = false; v.first = true; continue; }
      if (!v.active) { v.active = true; v.first = true; v.sm = wp - n + Pg; }
      var scale = Math.min(1, v.Pout / Pg);
      if (scale < 0.25) scale = 0.25;
      var gl = v.g * scale, gr = v.g * scale;
      if (v.pan > 0) gl *= (1 - 0.85 * v.pan); else if (v.pan < 0) gr *= (1 + 0.85 * v.pan);
      var guard = 0;
      while (v.sm - Pg < wp && guard++ < 64) {
        var desired = v.sm - this.D;
        if (v.first) {
          v.am = Math.round(desired);
          v.first = false;
        } else {
          var g2 = 0;
          while (v.am < desired - Pin * 0.5 && g2++ < 12) {
            v.am = this.refine(v.am, v.am + Math.round(Pin), Pin);
          }
          if (v.am < desired - Pin * 1.5 || v.am > desired + Pin * 1.5) v.am = Math.round(desired);
        }
        this.addGrain(v.am, v.sm, Pg, gl, gr);
        v.sm += v.Pout;
      }
    }
  }

  process(inputs, outputs) {
    var out = outputs[0];
    var o0 = out[0], o1 = out[1] || out[0];
    var n = o0.length;
    var inp = inputs[0] && inputs[0][0];
    var M = this.M, wp = this.wp, i;

    for (i = 0; i < n; i++) {
      var s = inp ? inp[i] : 0;
      this.inBuf[(wp + i) & M] = s;
      this.acc += s;
      this.accN++;
      if (this.accN >= this.ds) {
        this.dBuf[this.dwp & this.dM] = this.acc / this.ds;
        this.dwp++;
        this.acc = 0;
        this.accN = 0;
      }
    }
    this.wp = wp + n;
    this.blkN = n;
    this.blk++;
    if ((this.blk & 1) === 0) this.step();
    this.generate();

    var crush = this.p.crush;
    var hold = 1 + Math.floor(crush * crush * 14);
    var levels = Math.pow(2, 15 - crush * 11);
    var rp = this.rp;
    for (i = 0; i < n; i++) {
      var idx = (rp + i) & M;
      var l = this.oL[idx], r = this.oR[idx];
      this.oL[idx] = 0;
      this.oR[idx] = 0;
      if (l !== l) l = 0;
      if (r !== r) r = 0;
      if (crush > 0.005) {
        if (this.hc <= 0) {
          this.hL = Math.round(l * levels) / levels;
          this.hR = Math.round(r * levels) / levels;
          this.hc = hold;
        }
        this.hc--;
        l = this.hL;
        r = this.hR;
      }
      o0[i] = l;
      o1[i] = r;
    }
    this.rp = rp + n;

    if ((this.blk % 5) === 0) {
      this.port.postMessage({
        type: 'pitch',
        m: this.voiced ? this.m : -1,
        out: this.voiced ? this.outMidi : -1,
        note: this.voiced ? this.note : -1,
        rms: this.rms
      });
    }
    return true;
  }
}

registerProcessor('tune-processor', TuneProcessor);
`;
