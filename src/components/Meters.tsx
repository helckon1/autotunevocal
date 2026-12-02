import { useEffect, useRef } from "react";
import { engine } from "../audio/engine";

/** Сегментный LED-метр в стиле FL Studio. */
export function LedMeter({ label = "levels", stereo = false }: { label?: string; stereo?: boolean }) {
  const fill = useRef<HTMLDivElement>(null);
  const fill2 = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let a = 0;
    let b = 0;
    const toPct = (db: number) => Math.max(0, Math.min(1, (db + 54) / 54));
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const { inDb, outDb } = engine.levels();
      const t1 = toPct(inDb);
      const t2 = toPct(outDb);
      a = t1 > a ? t1 : a * 0.88 + t1 * 0.12;
      b = t2 > b ? t2 : b * 0.88 + t2 * 0.12;
      if (fill.current) fill.current.style.width = a * 100 + "%";
      if (fill2.current) fill2.current.style.width = b * 100 + "%";
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="flex flex-col gap-1">
      {[
        ["IN", fill],
        ["OUT", fill2],
      ].map(([l, r]) => (
        <div key={l as string} className="flex items-center gap-1.5">
          <span className="w-[18px] text-[8px] font-black tracking-wider text-[var(--fl-dim)]">{l as string}</span>
          <div className="led-meter" style={{ width: stereo ? 108 : 92 }} aria-label={`Уровень ${l as string}`}>
            <div ref={r as React.RefObject<HTMLDivElement | null>} className="led-meter-fill" />
            <div className="led-meter-segs" />
          </div>
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}
