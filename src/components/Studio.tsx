import { useEffect, useRef, useState } from "react";
import { engine } from "../audio/engine";

interface Take {
  id: number;
  url: string;
  blob: Blob;
  duration: number;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Страница REC: бит + запись результата (стиль FL Studio). */
export function Studio({ onError, onHint }: { onError: (m: string) => void; onHint: (s: string) => void }) {
  const [rec, setRec] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [takes, setTakes] = useState<Take[]>([]);
  const [beatName, setBeatName] = useState("");
  const [beatPlaying, setBeatPlaying] = useState(false);
  const [beatVol, setBeatVol] = useState(70);
  const [busy, setBusy] = useState<number | null>(null);
  const beatInput = useRef<HTMLInputElement>(null);
  const idRef = useRef(1);

  useEffect(() => {
    if (!rec) return;
    const t0 = performance.now();
    const i = window.setInterval(() => setElapsed((performance.now() - t0) / 1000), 200);
    return () => window.clearInterval(i);
  }, [rec]);

  const toggleRec = async () => {
    try {
      if (!rec) {
        await engine.startRecording();
        setElapsed(0);
        setRec(true);
      } else {
        const { blob, duration } = await engine.stopRecording();
        setRec(false);
        setTakes((t) => [{ id: idRef.current++, url: URL.createObjectURL(blob), blob, duration }, ...t]);
      }
    } catch (e) {
      setRec(false);
      onError(e instanceof Error ? e.message : "Не удалось записать дубль");
    }
  };

  const download = async (t: Take, idx: number) => {
    setBusy(t.id);
    try {
      let blob: Blob = t.blob;
      let ext = t.blob.type.includes("mp4") ? "m4a" : t.blob.type.includes("ogg") ? "ogg" : "webm";
      try {
        blob = await engine.toWav(t.blob);
        ext = "wav";
      } catch {
        /* отдаём как есть */
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `tuneforge-take-${takes.length - idx}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } finally {
      setBusy(null);
    }
  };

  const onBeat = async (f: File | undefined) => {
    if (!f) return;
    try {
      await engine.loadBeat(f);
      setBeatName(f.name);
    } catch {
      onError("Не удалось прочитать файл бита. Нужен mp3 / wav / ogg.");
    }
  };

  const toggleBeat = () => {
    if (!engine.hasBeat) return beatInput.current?.click();
    if (engine.beatPlaying) {
      engine.stopBeat();
      setBeatPlaying(false);
    } else {
      engine.playBeat();
      setBeatPlaying(true);
    }
  };

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {/* Бит */}
      <div className="fl-panel p-3">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="fl-panel-title">Beat · инструментал</span>
          <span className={"text-[9px] font-bold tracking-wider " + (beatPlaying ? "text-[var(--fl-led)]" : "text-[var(--fl-dim)]")}>
            {beatPlaying ? "● PLAY" : "■ STOP"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={toggleBeat} className={"fl-btn " + (beatPlaying ? "on" : "")} onMouseEnter={() => onHint("Бит играет мимо эффектов и попадает прямо в запись")}>
            {beatName ? (beatPlaying ? "■ Стоп бит" : "▶ Играть бит") : "＋ Загрузить бит"}
          </button>
          {beatName && (
            <button onClick={() => beatInput.current?.click()} className="fl-btn">
              заменить
            </button>
          )}
          <input ref={beatInput} type="file" accept="audio/*" className="hidden" onChange={(e) => onBeat(e.target.files?.[0])} />
        </div>
        <div className="mt-2 truncate text-[11px] text-[var(--fl-dim)]">{beatName || "Файл не выбран — вокал будет без минуса."}</div>
        <label className="mt-2.5 flex items-center gap-2.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fl-dim)]">
          Vol
          <input
            type="range"
            min={0}
            max={100}
            value={beatVol}
            onChange={(e) => {
              setBeatVol(+e.target.value);
              engine.setBeatVolume(+e.target.value / 100);
            }}
            onMouseEnter={() => onHint("Громкость бита в выходном миксе и в записи")}
            className="tf-range flex-1"
            aria-label="Громкость бита"
          />
          <span className="fl-lcd w-9 text-center text-[10px]">{beatVol}%</span>
        </label>
      </div>

      {/* Запись */}
      <div className="fl-panel p-3">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="fl-panel-title">Record · запись дубля</span>
          {rec ? (
            <span className="tf-pulse flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-[#ff5a3c]">
              ● REC {fmt(elapsed)}
            </span>
          ) : (
            <span className="text-[9px] tracking-wider text-[var(--fl-dim)]">READY</span>
          )}
        </div>
        <button onClick={toggleRec} className={"fl-btn " + (rec ? "on" : "")} onMouseEnter={() => onHint("Пишется то, что вы слышите: обработанный вокал + бит")}>
          {rec ? "■ Остановить" : "● Записать дубль"}
        </button>
        <p className="mt-2 text-[11px] leading-snug text-[var(--fl-dim)]">
          В поток пишется обработанный вокал и бит. Дубли можно скачать в WAV и перетащить в плейлист FL Studio.
        </p>
      </div>

      {takes.length > 0 && (
        <ul className="space-y-2 lg:col-span-2">
          {takes.map((t, i) => (
            <li key={t.id} className="tf-fade flex flex-wrap items-center gap-3 rounded-md border border-black/60 bg-black/30 p-2">
              <span className="text-[11px] font-bold text-white/80">Take {takes.length - i}</span>
              <span className="fl-lcd px-1.5 py-0.5 text-[10px]">{fmt(t.duration)}</span>
              <audio src={t.url} controls className="h-8 min-w-[160px] flex-1" />
              <button onClick={() => download(t, i)} disabled={busy === t.id} className="fl-btn disabled:opacity-50">
                {busy === t.id ? "…" : "⤓ WAV"}
              </button>
              <button
                onClick={() => {
                  URL.revokeObjectURL(t.url);
                  setTakes((x) => x.filter((y) => y.id !== t.id));
                }}
                className="fl-winbtn"
                aria-label="Удалить дубль"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
