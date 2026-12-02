import { useEffect, useRef } from "react";
import { engine } from "../audio/engine";
import { NOTE_NAMES } from "../audio/presets";

interface Props {
  mask: boolean[];
  power: boolean;
  source: string;
}

const noteLabel = (n: number) => NOTE_NAMES[((Math.round(n) % 12) + 12) % 12] + (Math.floor(Math.round(n) / 12) - 1);

function cssVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function PitchScope({ mask, power, source }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ mask, power, source });
  live.current = { mask, power, source };

  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext("2d")!;
    let raf = 0;
    let center = 60;
    let W = 0;
    let H = 0;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = cv.getBoundingClientRect();
      W = Math.max(1, Math.floor(r.width * dpr));
      H = Math.max(1, Math.floor(r.height * dpr));
      cv.width = W;
      cv.height = H;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const { mask, power, source } = live.current;
      const accent = cssVar("--accent", "#ff8a2b");
      const now = performance.now();
      const span = 7000;
      const hist = engine.history;

      g.clearRect(0, 0, W, H);
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#0b0e0b");
      bg.addColorStop(1, "#060706");
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      // автоцентр по недавнему питчу
      let sum = 0;
      let cnt = 0;
      for (let i = hist.length - 1; i >= 0 && i > hist.length - 90; i--) {
        if (hist[i].out >= 0 && now - hist[i].t < 2500) {
          sum += hist[i].out;
          cnt++;
        }
      }
      if (cnt > 5) center += (sum / cnt - center) * 0.04;
      const half = 9;
      const lo = center - half;
      const hi = center + half;
      const yOf = (m: number) => H - ((m - lo) / (hi - lo)) * H;
      const xOf = (t: number) => W - ((now - t) / span) * W;

      // нотная сетка
      g.font = `${10 * dpr}px ui-monospace, Menlo, monospace`;
      g.textBaseline = "middle";
      for (let n = Math.ceil(lo); n <= Math.floor(hi); n++) {
        const allowed = mask[((n % 12) + 12) % 12];
        const y = yOf(n);
        g.strokeStyle = allowed ? accent + "55" : "rgba(255,255,255,0.045)";
        g.lineWidth = allowed ? 1.2 * dpr : 1;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
        if (allowed) {
          g.fillStyle = "rgba(255,255,255,0.55)";
          g.fillText(noteLabel(n), 8 * dpr, y - 8 * dpr);
        }
      }

      // исходная высота
      g.lineJoin = "round";
      g.lineCap = "round";
      g.strokeStyle = "rgba(255,255,255,0.4)";
      g.lineWidth = 1.6 * dpr;
      g.beginPath();
      let pen = false;
      for (const f of hist) {
        if (now - f.t > span) continue;
        if (f.m < 0) {
          pen = false;
          continue;
        }
        const x = xOf(f.t);
        const y = yOf(f.m);
        if (!pen) {
          g.moveTo(x, y);
          pen = true;
        } else g.lineTo(x, y);
      }
      g.stroke();

      // скорректированная высота (LED-зелёный, как «выходной» канал во FL)
      g.save();
      g.strokeStyle = power ? cssVar("--fl-led", "#7cff6a") : "rgba(255,255,255,0.2)";
      g.lineWidth = 3.2 * dpr;
      if (power) {
        g.shadowColor = accent;
        g.shadowBlur = 14 * dpr;
      }
      g.beginPath();
      pen = false;
      for (const f of hist) {
        if (now - f.t > span) continue;
        if (f.out < 0) {
          pen = false;
          continue;
        }
        const x = xOf(f.t);
        const y = yOf(f.out);
        if (!pen) {
          g.moveTo(x, y);
          pen = true;
        } else g.lineTo(x, y);
      }
      g.stroke();
      g.restore();

      // текущая нота
      const last = hist[hist.length - 1];
      if (last && now - last.t < 300 && last.m >= 0) {
        const cents = Math.round((last.m - last.note) * 100);
        g.textAlign = "right";
        g.fillStyle = "#fff";
        g.font = `700 ${26 * dpr}px ui-sans-serif, system-ui`;
        g.fillText(noteLabel(last.note), W - 14 * dpr, 24 * dpr);
        g.font = `${11 * dpr}px ui-monospace, Menlo, monospace`;
        g.fillStyle = Math.abs(cents) < 15 ? "#7cff6a" : "#ff6a5a";
        g.fillText((cents > 0 ? "+" : "") + cents + " ¢ до коррекции", W - 14 * dpr, 46 * dpr);
        g.textAlign = "left";
      }

      if (source === "none") {
        g.textAlign = "center";
        g.fillStyle = "rgba(255,255,255,0.55)";
        g.font = `600 ${15 * dpr}px ui-sans-serif, system-ui`;
        g.fillText("Выберите источник: микрофон, демо-голос или файл", W / 2, H / 2 - 8 * dpr);
        g.fillStyle = "rgba(255,255,255,0.3)";
        g.font = `${12 * dpr}px ui-sans-serif, system-ui`;
        g.fillText("Белая линия — ваш голос · цветная — после коррекции", W / 2, H / 2 + 14 * dpr);
        g.textAlign = "left";
      }
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="h-full w-full rounded-xl" aria-label="Монитор высоты тона" />;
}
