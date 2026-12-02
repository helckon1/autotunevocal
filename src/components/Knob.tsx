import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { createPortal } from "react-dom";

export interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  def?: number;
  unit?: string;
  decimals?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  size?: number;
  hint?: string;
  onHint?: (s: string) => void;
}

/** Канал подсказок: App регистрирует сюда функцию, обновляющую hint-панель.
 *  Нужен, чтобы ручка не зависела от пропса onHint (иначе обёртка меняла бы
 *  тип компонента и React пересоздавал DOM-узел прямо во время перетаскивания). */
export const hintSink = { set: (_s: string) => {} };

interface DragState {
  mode: "rot" | "v";
  rect: DOMRect;
  lastAngle: number;
  acc: number;
  startY: number;
  startV: number;
}

const angleAt = (x: number, y: number, rect: DOMRect) =>
  (Math.atan2(y - (rect.top + rect.height / 2), x - (rect.left + rect.width / 2)) * 180) / Math.PI;

/**
 * FL-стиль ручка. Тянуть можно тремя способами:
 *  — по кругу (как в большинстве плагинов),
 *  — вверх/вниз (вертикальная тяга),
 *  — колесом мыши (Shift/Ctrl — точная подстройка).
 * ПКМ — меню: ввод значения, сброс, копирование.
 */
export function Knob({
  label,
  value,
  min,
  max,
  step = 1,
  def,
  unit = "",
  decimals,
  format,
  onChange,
  size = 54,
  hint,
  onHint,
}: KnobProps) {
  const [active, setActive] = useState(false);
  const [hover, setHover] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [bubble, setBubble] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<DragState | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const gid = "k" + useId().replace(/[^a-zA-Z0-9]/g, "");

  const dec = decimals ?? (step < 1 ? (step < 0.1 ? 2 : 1) : 0);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const snap = (v: number) => clamp(Math.round(v / step) * step);
  const frac = (value - min) / (max - min);
  const angle = -135 + 270 * frac;
  const bipolar = min < 0 && max > 0;
  const start = bipolar ? -135 + (270 * (0 - min)) / (max - min) : -135;

  const c = size / 2;
  const r = size / 2 - 4;
  const hit = size + 12;

  const text = format ? format(value) : value.toFixed(dec) + unit;
  const say = (on: boolean) =>
    (onHint ?? hintSink.set)(on ? `${label}${hint ? " · " + hint : ""} — ${text} (тяните по кругу или вверх/вниз, колесо мыши — шаг, Shift — точно, ПКМ — меню)` : "");

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    // мышь — только левая кнопка; тач и перо не имеют «кнопки» в этом смысле
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dist = Math.hypot(e.clientX - (rect.left + rect.width / 2), e.clientY - (rect.top + rect.height / 2));
    drag.current = {
      mode: dist > rect.width * 0.3 ? "rot" : "v",
      rect,
      lastAngle: angleAt(e.clientX, e.clientY, rect),
      acc: 0,
      startY: e.clientY,
      startV: value,
    };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* захват указателя не обязателен: двигаем и без него */
    }
    setActive(true);
    setBubble({ x: e.clientX, y: e.clientY });
    say(true);
  };

  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const k = e.shiftKey ? 0.15 : 1;
    if (d.mode === "rot") {
      const a = angleAt(e.clientX, e.clientY, d.rect);
      let delta = a - d.lastAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      d.lastAngle = a;
      d.acc += delta;
      onChange(snap(d.startV + (d.acc / 270) * (max - min) * k));
    } else {
      onChange(snap(d.startV + ((d.startY - e.clientY) / 200) * (max - min) * k));
    }
    setBubble({ x: e.clientX, y: e.clientY });
    say(true);
  };

  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setActive(false);
    setBubble(null);
    try {
      rootRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* */
    }
    say(hover);
  };

  // колесо мыши
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const fine = ev.shiftKey || ev.ctrlKey || ev.metaKey;
      const base = fine ? step : (max - min) / 100;
      const dir = ev.deltaY > 0 ? -1 : 1;
      onChange(snap(value + dir * base));
      setBubble({ x: ev.clientX, y: ev.clientY });
      say(true);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [value, step, max, min, onChange, say]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = (max - min) / 20;
    let nv = value;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") nv = value + (e.shiftKey ? big : step);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") nv = value - (e.shiftKey ? big : step);
    else if (e.key === "Home") nv = min;
    else if (e.key === "End") nv = max;
    else return;
    e.preventDefault();
    onChange(snap(nv));
    say(true);
  };

  const typeIn = () => {
    setMenu(null);
    const raw = window.prompt(`${label} (${min}…${max}${unit})`, String(value));
    if (raw === null) return;
    const parsed = parseFloat(raw.replace(",", "."));
    if (Number.isFinite(parsed)) {
      onChange(snap(parsed));
      say(true);
    }
  };

  const copyValue = () => {
    setMenu(null);
    navigator.clipboard?.writeText(String(value)).catch(() => undefined);
    (onHint ?? hintSink.set)(`${label}: значение ${text} скопировано в буфер обмена.`);
  };

  const [px, py] = polar(c, c, r - 3, angle);
  const [ix, iy] = polar(c, c, r - 11, angle);
  const lit = active || hover || !!menu;

  return (
    <div className="flex w-[74px] select-none flex-col items-center gap-1">
      <div
        ref={rootRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => def !== undefined && onChange(def)}
        onKeyDown={onKey}
        onMouseEnter={() => {
          setHover(true);
          say(true);
        }}
        onMouseLeave={() => {
          setHover(false);
          if (!drag.current) say(false);
        }}
        onFocus={() => say(true)}
        onBlur={() => say(false)}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
        style={{ width: hit, height: hit, touchAction: "none" }}
        className={
          "relative grid place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70 " +
          (active ? "cursor-grabbing" : "cursor-grab")
        }

      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <defs>
            <radialGradient id={gid} cx="34%" cy="26%" r="82%">
              <stop offset="0%" stopColor="#4b4b54" />
              <stop offset="55%" stopColor="#33333a" />
              <stop offset="100%" stopColor="#1e1e23" />
            </radialGradient>
          </defs>
          <path d={arc(c, c, r, -135, 135)} stroke="#121215" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d={arc(c, c, r, -135, 135)} stroke="#54545e" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          {Math.abs(angle - start) > 0.5 && (
            <path
              d={arc(c, c, r, Math.min(start, angle), Math.max(start, angle))}
              stroke="var(--accent)"
              strokeWidth="2.6"
              fill="none"
              strokeLinecap="round"
              style={{ filter: lit ? "drop-shadow(0 0 3px var(--accent))" : undefined }}
            />
          )}
          <circle cx={c} cy={c} r={r - 4.5} fill={`url(#${gid})`} stroke="#101014" />
          <circle cx={c} cy={c} r={r - 4.5} fill="none" stroke="rgba(255,255,255,0.14)" />
          <line x1={ix} y1={iy} x2={px} y2={py} stroke={lit ? "#fff" : "#d6d6dc"} strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>

      <span className="text-[8.5px] font-bold uppercase tracking-[0.1em] leading-none text-[var(--fl-dim)]">{label}</span>
      <span className={"fl-lcd px-1 text-[9.5px] leading-[13px] tabular-nums " + (lit ? "opacity-100" : "opacity-80")}>{text}</span>

      {/* значение под курсором при кручении */}
      {bubble &&
        createPortal(
          <div className="pointer-events-none fixed z-[100]" style={{ left: bubble.x + 16, top: bubble.y - 30 }}>
            <div className="fl-lcd rounded px-2 py-1 text-[11px] font-bold">
              {label}: {text}
            </div>
          </div>,
          document.body,
        )}

      {/* контекстное меню как у FL */}
      {menu &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[99]" onPointerDown={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
            <div className="fl-menu z-[100] w-[184px]" style={{ position: "fixed", left: menu.x, top: menu.y }}>
              <div className="fl-menu-head">{label}</div>
              <button className="fl-menu-item" onClick={typeIn}>
                Ввести значение…
              </button>
              {def !== undefined && (
                <button
                  className="fl-menu-item"
                  onClick={() => {
                    setMenu(null);
                    onChange(def);
                  }}
                >
                  Сбросить ({format ? format(def) : def.toFixed(dec) + unit})
                </button>
              )}
              <button className="fl-menu-item" onClick={copyValue}>
                Копировать значение
              </button>
              <div className="border-t border-black/60 bg-black/40 px-2.5 py-1 text-[9.5px] text-[var(--fl-dim)]">
                Колесо мыши — шаг · Shift — точно
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
