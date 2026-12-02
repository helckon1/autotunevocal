import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { engine, type SourceKind } from "./audio/engine";
import {
  DEFAULT_PARAMS,
  NOTE_NAMES,
  PRESETS,
  SCALES,
  extractPreset,
  findOwner,
  sameAsPreset,
  scaleMask,
  type Params,
  type Preset,
  type ScaleId,
} from "./audio/presets";
import { Knob, hintSink, type KnobProps } from "./components/Knob";
import { LedMeter } from "./components/Meters";
import { PianoKeys } from "./components/PianoKeys";
import { PitchScope } from "./components/PitchScope";
import { PresetBrowser } from "./components/PresetBrowser";
import { Studio } from "./components/Studio";

const USER_KEY = "tuneforge.user.v1";
const DEFAULT_HINT =
  "Ручки: тяните по кругу или вверх/вниз · колесо мыши — шаг (Shift/Ctrl — точно) · ПКМ — ввод значения и сброс · двойной клик — сброс к умолчанию.";

type TabId = "tune" | "layers" | "tone" | "space" | "rec" | "info";

const TABS: { id: TabId; label: string }[] = [
  { id: "tune", label: "Pitch" },
  { id: "layers", label: "Layers" },
  { id: "tone", label: "Tone" },
  { id: "space", label: "Space" },
  { id: "rec", label: "Rec" },
  { id: "info", label: "Info" },
];

function loadUser(): Preset[] {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as Preset[]) : [];
  } catch {
    return [];
  }
}

/** Обёртка ручки на уровне модуля: тип компонента стабилен между рендерами,
 *  иначе React пересоздавал бы DOM-узел и терял захват указателя во время
 *  перетаскивания (ручки «не крутились»). */
const Kn = (props: KnobProps) => <Knob {...props} size={props.size ?? 46} />;

const st = (v: number) => (v > 0 ? "+" : "") + v + " st";
const dbf = (v: number) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB";
const kf = (v: number) => (v / 1000).toFixed(1) + " k";
const pf = (v: number) => (v === 0 ? "0 ms" : v + " ms");

function FlBackdrop() {
  return (
    <>
      <div className="fl-backdrop" aria-hidden="true">
        <div className="fl-toolbar">
          {Array.from({ length: 14 }).map((_, i) => (
            <i key={i} className={i === 1 || i === 5 ? "on" : ""} />
          ))}
        </div>
        <div className="fl-browser">
          {Array.from({ length: 18 }).map((_, i) => (
            <b key={i} />
          ))}
        </div>
        <div className="fl-playlist">
          {[
            ["#ff8a2b", 62],
            ["#7cff6a", 44],
            ["#ff8a2b", 71],
            ["#5ab0ff", 38],
            ["#7cff6a", 55],
          ].map(([c, w], i) => (
            <div key={i} className="fl-clip" style={{ width: `${w}%`, background: `linear-gradient(90deg, ${c}bb, ${c}55)` }} />
          ))}
        </div>
        <div className="fl-mixer">
          {Array.from({ length: 11 }).map((_, i) => (
            <div
              key={i}
              className="fl-strip grid grid-rows-[1fr_auto] place-items-center"
              style={i === 3 ? { borderColor: "rgba(255,138,43,0.6)", boxShadow: "0 0 16px -4px rgba(255,138,43,0.7)" } : undefined}
            >
              {i === 3 && <span className="text-[8px] font-black tracking-wider text-[#ff8a2b]">TF</span>}
              <span className="mb-1 h-1 w-6 rounded-full" style={{ background: i === 3 ? "#ff8a2b" : "#3d3d44" }} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export default function App() {
  const first = PRESETS[0];
  const [params, setParams] = useState<Params>({ ...DEFAULT_PARAMS, ...first.params });
  const [activeId, setActiveId] = useState(first.id);
  const [userPresets, setUserPresets] = useState<Preset[]>(loadUser);
  const [power, setPower] = useState(true);
  const [monitor, setMonitor] = useState(true);
  const [source, setSource] = useState<SourceKind>("none");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tab, setTab] = useState<TabId>("tune");
  const [hint, setHint] = useState(DEFAULT_HINT);
  const [zoom, setZoom] = useState(1);
  const [flView, setFlView] = useState(true);
  const [minimized, setMinimized] = useState(false);
  const [size, setSize] = useState({ w: 1010, h: 0 });
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const fileInput = useRef<HTMLInputElement>(null);
  const bankInput = useRef<HTMLInputElement>(null);

  const say = useCallback((s: string) => setHint(s || "Готово."), []);

  const active = useMemo(() => PRESETS.find((p) => p.id === activeId) || userPresets.find((p) => p.id === activeId), [activeId, userPresets]);
  const owner = active ? findOwner(active) : undefined;
  const accent: [string, string] = owner?.colors ?? ["#ff8a2b", "#7a3a12"];
  const modified = active ? !sameAsPreset(params, active.params) : true;
  const mask = useMemo(() => scaleMask(params.key, params.scale, params.custom), [params.key, params.scale, params.custom]);
  const ordered = useMemo(() => [...PRESETS.filter((p) => p.group === "artist"), ...PRESETS.filter((p) => p.group === "genre"), ...userPresets], [userPresets]);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accent[0]);
    document.documentElement.style.setProperty("--accent2", accent[1]);
  }, [accent[0], accent[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    engine.setParams(params);
  }, [params]);

  useEffect(() => {
    (window as unknown as { __tuneforge: typeof engine }).__tuneforge = engine;
    hintSink.set = (s: string) => setHint(s || DEFAULT_HINT);
  }, []);

  useEffect(() => {
    localStorage.setItem(USER_KEY, JSON.stringify(userPresets));
  }, [userPresets]);

  // вид «окно в FL Studio» только на широких экранах
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1180px)");
    const apply = () => setFlView(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // начальная позиция «плавающего» окна
  useEffect(() => {
    if (!flView) return;
    const w = Math.min(size.w || 1010, window.innerWidth - 40);
    setPos({ x: Math.max(20, (window.innerWidth - w) / 2), y: Math.max(24, (window.innerHeight - 620) / 2) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flView]);

  const set = useCallback(<K extends keyof Params>(k: K, v: Params[K]) => setParams((p) => ({ ...p, [k]: v })), []);

  const applyPreset = useCallback((pr: Preset) => {
    setActiveId(pr.id);
    setParams((p) => ({ ...p, ...pr.params, custom: p.custom }));
    setMenuOpen(false);
    setTab("tune");
    say(`Пресет «${pr.name}» загружен. Тональность бита не меняется — проверьте Key/Scale.`);
  }, [say]);

  const step = (dir: 1 | -1) => {
    const i = ordered.findIndex((p) => p.id === activeId);
    const next = ordered[(i + dir + ordered.length) % ordered.length];
    if (next) applyPreset(next);
  };

  const setKey = (k: number) =>
    setParams((p) => {
      if (p.scale !== "custom") return { ...p, key: k };
      const d = k - p.key;
      return { ...p, key: k, custom: p.custom.map((_, i) => p.custom[(((i - d) % 12) + 12) % 12]) };
    });

  const toggleNote = (n: number) =>
    setParams((p) => {
      const m = scaleMask(p.key, p.scale, p.custom);
      m[n] = !m[n];
      return { ...p, scale: "custom", custom: m };
    });

  const savePreset = (name: string) => {
    const pr: Preset = { id: "user-" + Date.now(), group: "user", owner: "user", name, desc: "Пользовательский пресет", tags: [], params: extractPreset(params) };
    setUserPresets((u) => [pr, ...u]);
    setActiveId(pr.id);
    setMenuOpen(false);
    say(`Пресет «${name}» сохранён во вкладку «Мои» (localStorage браузера).`);
  };

  const exportBank = () => {
    const bank = { app: "TuneForge", version: 1, current: extractPreset(params), presets: userPresets };
    const url = URL.createObjectURL(new Blob([JSON.stringify(bank, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "tuneforge-preset-bank.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say("Банк пресетов выгружен: файл можно отдать другому человеку или загрузить в браузере на другой машине.");
  };

  const importBank = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text()) as { presets?: Preset[] };
      const incoming = Array.isArray(data.presets) ? data.presets.filter((p) => p && p.name && p.params) : [];
      setUserPresets((u) => [...incoming.map((p, i) => ({ ...p, id: p.id || `user-${Date.now()}-${i}`, group: "user" as const, owner: "user" })), ...u]);
      say(`Загружено пресетов из банка: ${incoming.length}`);
    } catch {
      setError("Не удалось прочитать банк пресетов — нужен JSON, выгруженный этим же плагином.");
    }
  };

  const pickSource = async (k: Exclude<SourceKind, "none">) => {
    setError(null);
    if (source === k) {
      engine.stopSource();
      setSource("none");
      say("Источник отключён.");
      return;
    }
    setBusy(true);
    try {
      await engine.init();
      engine.setParams(params);
      if (k === "mic") {
        await engine.startMic();
        say("Микрофон подключён. Наденьте наушники: иначе колонки создадут обратную связь.");
      } else if (k === "demo") {
        engine.startDemo();
        say("Демо-голос поёт фальшиво в ля-миноре — так слышно, как пресет тянет ноты в гамму.");
      } else {
        if (!engine.hasFile) {
          fileInput.current?.click();
          setBusy(false);
          return;
        }
        engine.startFile();
        say("Файл зациклен и идёт через всю цепочку обработки.");
      }
      setSource(k);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(
        /permission|denied|NotAllowed/i.test(msg)
          ? "Нет доступа к микрофону. Разрешите его в настройках браузера или попробуйте «Демо» / «Файл»."
          : /NotFound|Requested device/i.test(msg)
            ? "Микрофон не найден. Подключите его или попробуйте «Демо» / «Файл»."
            : "Ошибка аудио: " + msg,
      );
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      await engine.loadFile(f);
      engine.setParams(params);
      engine.startFile();
      setFileName(f.name);
      setSource("file");
      say("Файл зациклен и идёт через всю цепочку обработки.");
    } catch {
      setError("Не удалось прочитать аудиофайл. Попробуйте mp3 / wav / ogg.");
    } finally {
      setBusy(false);
    }
  };

  const togglePower = async () => {
    const v = !power;
    setPower(v);
    try {
      await engine.init();
    } catch {
      /* */
    }
    engine.setPower(v);
    say(v ? "Эффект включён." : "Bypass: слышен чистый необработанный сигнал.");
  };

  const toggleMonitor = () => {
    const v = !monitor;
    setMonitor(v);
    engine.setMonitor(v);
    say(v ? "Мониторинг включён — вы слышите обработанный сигнал." : "Мониторинг выключен — обработка идёт, но в выход не подаётся.");
  };

  // перетаскивание окна за шапку
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const onTitleDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, input, select")) return;
    if (!flView) return;
    dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onTitleMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setPos({ x: Math.max(-200, e.clientX - dragRef.current.dx), y: Math.max(0, e.clientY - dragRef.current.dy) });
  };

  // ресайз окна за правый нижний угол
  const resizeRef = useRef<{ x: number; w: number } | null>(null);
  const onGripDown = (e: React.PointerEvent) => {
    resizeRef.current = { x: e.clientX, w: size.w };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onGripMove = (e: React.PointerEvent) => {
    if (!resizeRef.current) return;
    setSize((s) => ({ ...s, w: Math.max(680, Math.min(1500, resizeRef.current!.w + (e.clientX - resizeRef.current!.x))) }));
  };

  const sources: { id: Exclude<SourceKind, "none">; label: string }[] = [
    { id: "mic", label: "Микрофон" },
    { id: "demo", label: "Демо" },
    { id: "file", label: "Файл" },
  ];


  const hostStyle: React.CSSProperties =
    flView && !minimized
      ? { position: "fixed", left: pos.x, top: pos.y, width: size.w, maxHeight: "calc(100vh - 20px)", overflowY: "auto" }
      : { width: "100%", maxWidth: 1240 };

  const win = (
    <div style={hostStyle}>
      <div className="fl-win tf-fade relative" style={{ zoom }}>
      {/* ── шапка-обёртка ── */}
      <div className="fl-titlebar" onPointerDown={onTitleDown} onPointerMove={onTitleMove} onPointerUp={() => (dragRef.current = null)}>
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent[0], boxShadow: `0 0 8px ${accent[0]}` }} />
        <span className="text-[12px] font-bold tracking-tight text-white/90">TuneForge</span>
        <span className="rounded border border-black/60 bg-black/40 px-1.5 py-0.5 text-[8.5px] font-black tracking-widest text-[var(--fl-dim)]">VST3 · FX</span>
        <span className="hidden text-[10px] text-[var(--fl-dim)] lg:inline">— авто-тюн с пресетами артистов и жанров</span>
        <div className="ml-auto flex items-center gap-1.5">
          <button className="fl-winbtn" onClick={() => setMinimized(true)} aria-label="Свернуть окно плагина" title="Свернуть">
            –
          </button>
          <button className="fl-winbtn" onClick={() => setZoom((z) => (z >= 1.2 ? 0.8 : z + 0.2))} aria-label="Изменить масштаб интерфейса" title="Масштаб интерфейса (как DPI-зум у VST)">
            ▢
          </button>
          <button className="fl-winbtn" onClick={() => setFlView((v) => !v)} aria-label="Переключить вид: окно в FL Studio или во всю ширину" title={flView ? "Развернуть на всю ширину" : "Вернуть плавающее окно"}>
            {flView ? "⤢" : "⤡"}
          </button>
          <button className="fl-winbtn" onClick={() => setMinimized(true)} aria-label="Закрыть окно плагина" title="Закрыть">
            ✕
          </button>
        </div>
      </div>

      {/* ── строка пресетов (wrapper preset bar) ── */}
      <div className="relative flex flex-wrap items-center gap-2 border-b border-black/70 bg-black/25 px-2.5 py-2">
        <button className="fl-winbtn" onClick={() => step(-1)} aria-label="Предыдущий пресет" title="Предыдущий пресет">
          ◀
        </button>
        <button className="fl-winbtn" onClick={() => step(1)} aria-label="Следующий пресет" title="Следующий пресет">
          ▶
        </button>
        <button onClick={() => setMenuOpen((v) => !v)} className="fl-lcd flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[11.5px]" aria-expanded={menuOpen} aria-label="Открыть список пресетов">
          <span className="truncate text-[var(--fl-led)]">{active ? (owner && active.group === "artist" ? `${owner.name} / ${active.name}` : active.name) : "—"}</span>
          {modified && <span className="ml-auto shrink-0 text-[9px] text-[var(--fl-amber)]">● edited</span>}
          <span className="shrink-0 text-[9px] text-[var(--fl-dim)]">▼</span>
        </button>
        <button onClick={() => setMenuOpen((v) => !v)} className="fl-btn" onMouseEnter={() => say("Сохранить текущее положение всех ручек как новый пресет или выбрать готовый")}>
          Presets
        </button>

        {menuOpen && (
          <PresetBrowser
            activeId={activeId}
            userPresets={userPresets}
            onSelect={applyPreset}
            onSave={savePreset}
            onDelete={(id) => setUserPresets((u) => u.filter((p) => p.id !== id))}
            onClose={() => setMenuOpen(false)}
          />
        )}
      </div>

      {/* ── верхняя панель: питание, источник, метры ── */}
      <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
        <button
          onClick={togglePower}
          aria-pressed={power}
          className={
            "flex items-center gap-2 rounded-md border px-3 py-2 text-[10px] font-black tracking-[0.14em] transition-all " +
            (power ? "border-black/70 text-black" : "border-black/70 bg-[#2a2a2f] text-[var(--fl-dim)]")
          }
          style={power ? { background: `linear-gradient(180deg, ${accent[0]}, color-mix(in srgb, ${accent[0]} 55%, #000))`, boxShadow: `0 0 14px -2px ${accent[0]}` } : undefined}
          onMouseEnter={() => say("POWER / BYPASS: включает и выключает всю обработку для сравнения «до и после»")}
        >
          <span className={"h-2 w-2 rounded-full " + (power ? "bg-black/80" : "bg-[var(--fl-dim)]")} />
          {power ? "ON" : "BYPASS"}
        </button>

        <div className="flex items-center gap-1 rounded-md border border-black/70 bg-black/30 p-1" role="group" aria-label="Источник звука">
          {sources.map((s) => (
            <button
              key={s.id}
              onClick={() => pickSource(s.id)}
              disabled={busy}
              aria-pressed={source === s.id}
              onMouseEnter={() =>
                say(
                  s.id === "mic"
                    ? "Микрофон: live-режим, нужны наушники. Задержка ≈ 36 мс + буфер звуковой карты."
                    : s.id === "demo"
                      ? "Демо-голос: синтетический фальшивящий вокал в Am для проверки пресета без микрофона."
                      : "Файл: загрузите mp3/wav с вокалом — он зациклится и пройдёт через цепочку.",
                )
              }
              className={
                "rounded px-2.5 py-1.5 text-[10.5px] font-bold transition-colors disabled:opacity-50 " +
                (source === s.id ? "text-black" : "text-[var(--fl-dim)] hover:text-white")
              }
              style={source === s.id ? { background: accent[0] } : undefined}
            >
              {s.label}
            </button>
          ))}
        </div>

        {source === "file" && fileName && (
          <button onClick={() => fileInput.current?.click()} className="fl-btn max-w-[130px] truncate" onMouseEnter={() => say("Выбрать другой вокальный файл")}>
            ↻ {fileName}
          </button>
        )}

        <button onClick={toggleMonitor} aria-pressed={monitor} className={"fl-btn " + (monitor ? "" : "opacity-60")} onMouseEnter={() => say("Мониторинг: подавать обработанный сигнал в выход (наушники/колонки)")}>
          🎧 Monitor {monitor ? "on" : "off"}
        </button>

        <div className="ml-auto flex items-center gap-3">
          <LedMeter stereo />
          <div className="fl-lcd px-2 py-1 text-[10px] leading-tight">
            <div>IN {NOTE_NAMES[params.key]} · {SCALES[params.scale].name}</div>
            <div className="text-[var(--fl-dim)]" style={{ color: "rgba(124,255,106,0.55)" }}>
              {params.retune === 0 ? "HARD-TUNE" : `RETUNE ${params.retune} ms`}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-3 mb-2 flex items-center justify-between gap-3 rounded-md border border-[#ff5a3c]/40 bg-[#ff5a3c]/12 px-3 py-2 text-[11.5px] text-[#ffb3a6]">
          <span>⚠ {error}</span>
          <button onClick={() => setError(null)} className="fl-winbtn" aria-label="Закрыть сообщение об ошибке">
            ✕
          </button>
        </div>
      )}

      {/* ── вкладки-страницы ── */}
      <div className="flex flex-wrap items-end gap-1 px-3 pt-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            className="fl-tab"
            data-on={tab === t.id ? "1" : "0"}
            onClick={() => setTab(t.id)}
            onMouseEnter={() =>
              say(
                t.id === "tune"
                  ? "Pitch: коррекция высоты тона — ретюн, глубина, допуск, транспозиция"
                  : t.id === "layers"
                    ? "Layers: параллельные голоса (октава, терция, квинта) и ширина стерео"
                    : t.id === "tone"
                      ? "Tone: вход, эквалайзер, de-esser, компрессия, дисторшн и кранч"
                      : t.id === "space"
                        ? "Space: хорус, ping-pong дилей и реверб"
                        : t.id === "rec"
                          ? "Rec: бит и запись обработанного дубля в WAV"
                          : "Info: как подключить плагин во FL Studio, банк пресетов, описание алгоритма",
              )
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="px-3 pb-3 pt-2">
        {tab === "tune" && (
          <div className="space-y-3">
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
              <div className="fl-panel overflow-hidden p-1.5">
                <div className="h-[196px] sm:h-[226px]">
                  <PitchScope mask={mask} power={power} source={source} />
                </div>
              </div>
              <div className="fl-panel flex flex-col gap-2.5 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[9.5px] font-black tracking-widest text-[var(--fl-dim)]">
                    KEY
                    <select className="tf-select" value={params.key} onChange={(e) => setKey(+e.target.value)} aria-label="Тональность">
                      {NOTE_NAMES.map((n, i) => (
                        <option key={n} value={i}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-[9.5px] font-black tracking-widest text-[var(--fl-dim)]">
                    SCALE
                    <select className="tf-select" value={params.scale} onChange={(e) => set("scale", e.target.value as ScaleId)} aria-label="Гамма">
                      {(Object.keys(SCALES) as ScaleId[]).map((s) => (
                        <option key={s} value={s}>
                          {SCALES[s].name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <PianoKeys mask={mask} root={params.key} onToggle={toggleNote} />
                <p className="text-[10.5px] leading-snug text-[var(--fl-dim)]">
                  Укажите тональность бита — пресеты её не меняют. Клик по клавише включает/выключает ноту (переход в свою гамму).
                </p>
              </div>
            </div>
            <div className="fl-panel flex flex-wrap items-start gap-3 p-3">
              <Kn label="Retune" hint="Скорость привязки к ноте: 0 мс — мгновенный «робот», 40–100 мс — незаметная коррекция" value={params.retune} min={0} max={300} def={20} format={pf} onChange={(v) => set("retune", v)} size={52} />
              <Kn label="Amount" hint="Глубина коррекции: 100% — полная привязка к гамме" value={params.amount} min={0} max={100} def={100} unit="%" onChange={(v) => set("amount", v)} size={52} />
              <Kn label="Flex" hint="Допуск в центах: отклонения внутри допуска не правятся, вокал остаётся живым" value={params.flex} min={0} max={50} def={0} format={(v) => v + " ¢"} onChange={(v) => set("flex", v)} size={52} />
              <Kn label="Transpose" hint="Сдвиг голоса в полутонах ДО привязки к гамме (приём hyperpop / sped-up)" value={params.transpose} min={-12} max={12} def={0} format={st} onChange={(v) => set("transpose", v)} size={52} />
              <Kn label="Low cut" hint="ФНЧ перед тюнером: убирает гул и защищает детектор высоты" value={params.lowCut} min={20} max={400} step={5} def={100} unit=" Hz" onChange={(v) => set("lowCut", v)} size={46} />
              <p className="max-w-[330px] pt-1 text-[10.5px] leading-relaxed text-[var(--fl-dim)]">
                Детектор YIN ловит высоту тона, привязывает её к ближайшей ноте гаммы, затем голос пересинтезируется методом PSOLA — тембр и разборчивость сохраняются.
              </p>
            </div>
          </div>
        )}

        {tab === "layers" && (
          <div className="space-y-3">
            <div className="fl-panel flex flex-wrap items-start gap-4 p-3">
              <div>
                <div className="fl-panel-title mb-2">Voice 1</div>
                <div className="flex gap-2">
                  <Kn label="Interval" hint="Интервал первого параллельного голоса в полутонах (подтягивается к гамме)" value={params.h1Int} min={-24} max={24} def={12} format={st} onChange={(v) => set("h1Int", v)} />
                  <Kn label="Level" hint="Громкость первого голоса относительно лида" value={params.h1Lvl} min={0} max={100} def={0} unit="%" onChange={(v) => set("h1Lvl", v)} />
                </div>
              </div>
              <div>
                <div className="fl-panel-title mb-2">Voice 2</div>
                <div className="flex gap-2">
                  <Kn label="Interval" hint="Интервал второго параллельного голоса в полутонах" value={params.h2Int} min={-24} max={24} def={7} format={st} onChange={(v) => set("h2Int", v)} />
                  <Kn label="Level" hint="Громкость второго голоса" value={params.h2Lvl} min={0} max={100} def={0} unit="%" onChange={(v) => set("h2Lvl", v)} />
                </div>
              </div>
              <div>
                <div className="fl-panel-title mb-2">Stereo</div>
                <Kn label="Width" hint="Развод голосов по панораме: чем больше, тем шире стека" value={params.width} min={0} max={100} def={65} unit="%" onChange={(v) => set("width", v)} />
              </div>
              <div>
                <div className="fl-panel-title mb-2">Chorus</div>
                <Kn label="Mix" hint="Хорус на общей шине: даёт «плавающий» эффект как у Yeat и в hyperpop" value={params.chorus} min={0} max={100} def={0} unit="%" onChange={(v) => set("chorus", v)} />
              </div>
            </div>
            <div className="fl-panel flex flex-wrap items-center gap-2 p-3">
              <span className="fl-panel-title mr-1">Быстрый интервал Voice 1:</span>
              {(
                [
                  ["Октава ↑", 12],
                  ["Октава ↓", -12],
                  ["Терция", 4],
                  ["Квинта", 7],
                ] as [string, number][]
              ).map(([n, v]) => (
                <button key={n} onClick={() => set("h1Int", v)} className="fl-btn" onMouseEnter={() => say(`Интервал Voice 1 = ${v > 0 ? "+" : ""}${v} полутонов`)}>
                  {n}
                </button>
              ))}
              <span className="text-[10px] text-[var(--fl-dim)]">Слои октавой — база Travis Scott и rage-вокала; терция/квинта — «хор» в духе DONDA.</span>
            </div>
          </div>
        )}

        {tab === "tone" && (
          <div className="fl-panel flex flex-wrap items-start gap-4 p-3">
            <div>
              <div className="fl-panel-title mb-2">Input</div>
              <div className="flex gap-2">
                <Kn label="Gain" hint="Входной gain: ставьте так, чтобы IN-метр не уходил в красное" value={params.inGain} min={-12} max={18} step={0.5} def={0} format={dbf} onChange={(v) => set("inGain", v)} />
              </div>
            </div>
            <div>
              <div className="fl-panel-title mb-2">EQ</div>
              <div className="flex gap-2">
                <Kn label="Low 120" hint="Полка низа 120 Гц: тепло и грудь голоса" value={params.eqLow} min={-12} max={12} step={0.5} def={0} format={dbf} onChange={(v) => set("eqLow", v)} />
                <Kn label="Mud 300" hint="Вырез «мутной» области 300 Гц" value={params.eqMud} min={-12} max={12} step={0.5} def={0} format={dbf} onChange={(v) => set("eqMud", v)} />
                <Kn label="Mid 1.5k" hint="Средние 1.5 кГц: тело и гнусавость" value={params.eqMid} min={-12} max={12} step={0.5} def={0} format={dbf} onChange={(v) => set("eqMid", v)} />
                <Kn label="Pres 4k" hint="Присутствие 4 кГц: разборчивость и атака" value={params.eqPres} min={-12} max={12} step={0.5} def={0} format={dbf} onChange={(v) => set("eqPres", v)} />
                <Kn label="Air 10k" hint="Полка воздуха 10 кГц: блеск для hyperpop и pop" value={params.eqAir} min={-12} max={12} step={0.5} def={0} format={dbf} onChange={(v) => set("eqAir", v)} />
              </div>
            </div>
            <div>
              <div className="fl-panel-title mb-2">Dynamics</div>
              <div className="flex gap-2">
                <Kn label="De-ess" hint="De-esser на 7 кГц: прижимает шипящие после дисторшна" value={params.deEss} min={0} max={100} def={25} unit="%" onChange={(v) => set("deEss", v)} />
                <Kn label="Comp" hint="Компрессор: от мягкого до «в хлам» (rage-вокал)" value={params.comp} min={0} max={100} def={45} unit="%" onChange={(v) => set("comp", v)} />
              </div>
            </div>
            <div>
              <div className="fl-panel-title mb-2">Colour</div>
              <div className="flex gap-2">
                <Kn label="Drive" hint="Транзисторная насыщенность: основа звука Yeat и Travis" value={params.drive} min={0} max={100} def={0} unit="%" onChange={(v) => set("drive", v)} />
                <Kn label="Crush" hint="Bitcrusher: даунсемпл и квантование — «статика» и lo-fi" value={params.crush} min={0} max={100} def={0} unit="%" onChange={(v) => set("crush", v)} />
              </div>
            </div>
            <div>
              <div className="fl-panel-title mb-2">Output</div>
              <Kn label="Level" hint="Выходной уровень плагина перед лимитером" value={params.out} min={-18} max={6} step={0.5} def={0} format={dbf} onChange={(v) => set("out", v)} />
            </div>
          </div>
        )}

        {tab === "space" && (
          <div className="fl-panel flex flex-wrap items-start gap-4 p-3">
            <div>
              <div className="fl-panel-title mb-2">Ping-pong delay</div>
              <div className="flex gap-2">
                <Kn label="Time" hint="Время дилея в мс: 214 мс ≈ 1/8 при 140 BPM" value={params.delayTime} min={20} max={1000} def={320} unit=" ms" onChange={(v) => set("delayTime", v)} />
                <Kn label="Feedback" hint="Количество повторов" value={params.delayFb} min={0} max={90} def={25} unit="%" onChange={(v) => set("delayFb", v)} />
                <Kn label="Tone" hint="Фильтр повторов: выше — ярче" value={params.delayTone} min={1000} max={12000} step={100} def={5500} format={kf} onChange={(v) => set("delayTone", v)} />
                <Kn label="Mix" hint="Микс дилея" value={params.delayMix} min={0} max={100} def={0} unit="%" onChange={(v) => set("delayMix", v)} />
              </div>
            </div>
            <div>
              <div className="fl-panel-title mb-2">Reverb</div>
              <div className="flex gap-2">
                <Kn label="Decay" hint="Время реверберации: 3+ с — «космос» Travis Scott" value={params.revDecay} min={0.2} max={8} step={0.1} def={1.8} unit=" s" onChange={(v) => set("revDecay", v)} size={50} />
                <Kn label="Pre" hint="Предзадержка: разделяет голос и хвост" value={params.revPre} min={0} max={120} def={20} unit=" ms" onChange={(v) => set("revPre", v)} />
                <Kn label="Damp" hint="Затемнение хвоста (low-pass на реверб-возврате)" value={params.revDamp} min={1500} max={14000} step={100} def={7000} format={kf} onChange={(v) => set("revDamp", v)} />
                <Kn label="Mix" hint="Микс реверба" value={params.revMix} min={0} max={100} def={10} unit="%" onChange={(v) => set("revMix", v)} />
              </div>
            </div>
            <div>
              <div className="fl-panel-title mb-2">Chorus</div>
              <Kn label="Mix" hint="Дублирует хорус и здесь — общая шина эффектов" value={params.chorus} min={0} max={100} def={0} unit="%" onChange={(v) => set("chorus", v)} />
            </div>
            <p className="max-w-[300px] self-center text-[10.5px] leading-relaxed text-[var(--fl-dim)]">
              Реверб и дилей работают на шине: сначала FX-шина, затем общий выход с лимитером. Для rage держите реверб коротким и тёмным, для Travis — длинным с предзадержкой.
            </p>
          </div>
        )}

        {tab === "rec" && <Studio onError={setError} onHint={say} />}

        {tab === "info" && (
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="fl-panel p-3.5">
              <div className="fl-panel-title mb-2">Подключение во FL Studio</div>
              <ol className="space-y-1.5 text-[11.5px] leading-relaxed text-[var(--fl-text)]">
                <li><b>1.</b> Добавьте дорожку, включите в ней запись с микрофона (R)</li>
                <li><b>2.</b> Откройте микшер (F9), выберите канал этой дорожки</li>
                <li><b>3.</b> В слот <b>3</b> повесьте TuneForge, вход ставьте <b>Input — ваш микрофон</b></li>
                <li><b>4.</b> Слот с плагином сделайте <b>шиной записи</b> (иконка «Record arm» на слоте)</li>
                <li><b>5.</b> Пишите вокал под бит: бит — в плейлист или в слот «Rec» этого плагина</li>
                <li><b>6.</b> Готовый дубль скачайте WAV и перетащите в плейлист</li>
              </ol>
              <p className="mt-2.5 rounded border border-black/60 bg-black/25 p-2 text-[10.5px] leading-relaxed text-[var(--fl-dim)]">
                Плагин ставится в слот с включённым мониторингом, чтобы слышать себя в наушниках в реальном времени. Задержка ≈ 36 мс алгоритма + буфер ASIO: во FL уменьшите Buffer length в Audio settings.
              </p>
            </div>

            <div className="fl-panel p-3.5">
              <div className="fl-panel-title mb-2">Банк пресетов</div>
              <div className="flex flex-wrap gap-2">
                <button className="fl-btn" onClick={exportBank} onMouseEnter={() => say("Выгрузить все свои пресеты в JSON-файл")}>
                  ⤓ Export bank
                </button>
                <button className="fl-btn" onClick={() => bankInput.current?.click()} onMouseEnter={() => say("Загрузить JSON-банк пресетов")}>
                  ⤒ Import bank
                </button>
                <input ref={bankInput} type="file" accept="application/json" className="hidden" onChange={(e) => importBank(e.target.files?.[0])} />
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--fl-dim)]">
                Свои пресеты хранятся в браузере (localStorage). Банк — способ перенести их на другую машину или поделиться с другом.
              </p>
              <div className="fl-panel-title mb-2 mt-3.5">Сигнальная цепь</div>
              <p className="font-mono text-[10px] leading-relaxed text-[var(--fl-dim)]">
                IN → HPF → YIN pitch detect → scale snap → PSOLA resynth (3 голоса) → EQ ×5 → de-ess → drive → comp → chorus/delay/reverb → limiter → OUT
              </p>
            </div>

            <div className="fl-panel p-3.5 lg:col-span-2">
              <div className="fl-panel-title mb-2">О пресетах артистов</div>
              <p className="text-[11.5px] leading-relaxed text-[var(--fl-dim)]">
                Пресеты собраны по открытым описаниям вокальных цепочек (скорость ретюна, слои, насыщение, реверб/дилей, EQ): Travis Scott (hard-tune + большой зал + октавные слои), Kanye West (808s / Yeezus / DONDA), Yeat (melodic rage и blown-out),
                madk1d (digicore: питч вверх, воздух, кранч), Villain (тёмный кинематографичный вокал). Это приближения, а не официальные настройки: итоговое сходство зависит от голоса, микрофона и тональности бита. Тональность пресеты не меняют —
                выставляйте Key под свой минус.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ── hint-панель и статус ── */}
      <div className="fl-hintbar">
        <span className="font-mono text-[10.5px] text-[var(--fl-text)]">HINT</span>
        <span className="min-w-0 flex-1 truncate">{hint}</span>
        <span className="hidden shrink-0 font-mono text-[10px] text-[var(--fl-dim)] sm:inline">{engine.sampleRate / 1000} kHz · ~36 ms DSP</span>
        <span className="shrink-0 font-mono text-[10px] text-[var(--fl-dim)]">{Math.round(zoom * 100)}%</span>
      </div>

      {flView && (
        <div
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={() => (resizeRef.current = null)}
          className="absolute bottom-0 right-0 h-5 w-5 cursor-nwse-resize"
          title="Потянуть за угол — изменить размер окна"
          aria-label="Изменить размер окна"
        >
          <svg viewBox="0 0 20 20" className="h-full w-full text-[var(--fl-dim)]">
            <g fill="currentColor">
              {[12, 15, 18].map((y) =>
                [12, 15, 18].map((x) => (x + y >= 30 ? <rect key={`${x}-${y}`} x={x} y={y} width="1.6" height="1.6" rx="0.5" /> : null)),
              )}
            </g>
          </svg>
        </div>
      )}
      </div>
    </div>
  );

  return (
    <div className="fl-stage">
      <input ref={fileInput} type="file" accept="audio/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      {flView && <FlBackdrop />}

      {!flView ? (
        <div className="relative z-10 mx-auto px-2 py-3 sm:px-4 sm:py-6">{win}</div>
      ) : minimized ? (
        <div className="relative z-10 h-screen" />
      ) : (
        <div className="relative z-10 h-screen">{win}</div>
      )}

      {minimized && (
        <button
          onClick={() => setMinimized(false)}
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-black/70 bg-[#2c2c31] px-4 py-2.5 text-xs font-bold text-[var(--fl-text)] shadow-2xl hover:bg-[#3a3a41]"
        >
          ⟲ Развернуть TuneForge (слот 3 микшера)
        </button>
      )}
    </div>
  );
}
