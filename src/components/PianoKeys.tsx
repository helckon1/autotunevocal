import { NOTE_NAMES } from "../audio/presets";

interface Props {
  mask: boolean[];
  root: number;
  onToggle: (note: number) => void;
}

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK: { note: number; pos: number }[] = [
  { note: 1, pos: 1 },
  { note: 3, pos: 2 },
  { note: 6, pos: 4 },
  { note: 8, pos: 5 },
  { note: 10, pos: 6 },
];

/** Клавиатура гаммы: клик включает/выключает ноту (как в FL-пиано ролле). */
export function PianoKeys({ mask, root, onToggle }: Props) {
  return (
    <div className="relative h-[86px] w-full select-none" role="group" aria-label="Разрешённые ноты гаммы">
      <div className="flex h-full w-full gap-[3px]">
        {WHITE.map((n) => {
          const on = mask[n];
          return (
            <button
              key={n}
              onClick={() => onToggle(n)}
              aria-pressed={on}
              aria-label={NOTE_NAMES[n]}
              className={
                "relative flex-1 rounded-b-md border text-[9.5px] font-bold transition-all " +
                (on
                  ? "border-black/70 text-black/80 shadow-[inset_0_-6px_10px_-6px_rgba(0,0,0,0.7)]"
                  : "border-black/70 bg-gradient-to-b from-[#cfcfd6] to-[#9d9da6] text-black/35 hover:from-[#e3e3e9]")
              }
              style={on ? { background: `linear-gradient(180deg, #f1f1f4, color-mix(in srgb, var(--accent) 78%, #000))` } : undefined}
            >
              <span className="absolute inset-x-0 bottom-1">{NOTE_NAMES[n]}</span>
              {n === root && <span className="absolute left-1/2 top-1.5 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[var(--accent)] shadow-[0_0_6px_var(--accent)]" />}
            </button>
          );
        })}
      </div>
      {BLACK.map(({ note, pos }) => {
        const on = mask[note];
        return (
          <button
            key={note}
            onClick={() => onToggle(note)}
            aria-pressed={on}
            aria-label={NOTE_NAMES[note]}
            style={{ left: `calc(${(pos / 7) * 100}% - 11px)`, width: 22 }}
            className={
              "absolute top-0 h-[52px] rounded-b border text-[8px] font-bold transition-all " +
              (on
                ? "border-black bg-[var(--accent)] text-black/80 shadow-[0_0_10px_-1px_var(--accent)]"
                : "border-black bg-gradient-to-b from-[#232327] to-[#101013] text-white/25 hover:from-[#32323a]")
            }
          >
            {note === root && <span className="mx-auto block h-1.5 w-1.5 rounded-full bg-white" />}
          </button>
        );
      })}
    </div>
  );
}
