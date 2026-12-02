import { useEffect, useRef, useState } from "react";
import { ARTISTS, GENRES, PRESETS, findOwner, type Preset } from "../audio/presets";

interface Props {
  activeId: string;
  userPresets: Preset[];
  onSelect: (p: Preset) => void;
  onSave: (name: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

function Chip({ a }: { a: { colors: [string, string]; initials: string } }) {
  return (
    <span
      className="grid h-5 w-5 shrink-0 place-items-center rounded text-[8px] font-black text-black/80"
      style={{ background: `linear-gradient(135deg, ${a.colors[0]}, ${a.colors[1]})` }}
    >
      {a.initials}
    </span>
  );
}

/** Выпадающее меню пресетов в стиле FL Studio (browser-подобный список). */
export function PresetBrowser({ activeId, userPresets, onSelect, onSave, onDelete, onClose }: Props) {
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const query = q.trim().toLowerCase();

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [onClose]);

  const match = (p: Preset) => !query || p.name.toLowerCase().includes(query) || p.tags.some((t) => t.includes(query));

  const artists = ARTISTS.filter(
    (a) => !query || a.name.toLowerCase().includes(query) || PRESETS.some((p) => p.owner === a.id && match(p)),
  );
  const genres = GENRES.filter((g) => !query || g.name.toLowerCase().includes(query) || PRESETS.some((p) => p.owner === g.id && match(p)));
  const mine = userPresets.filter(match);
  const nothing = artists.length === 0 && genres.length === 0 && mine.length === 0;

  return (
    <div ref={box} className="fl-menu tf-fade w-[440px] max-w-[92vw]">
      <div className="flex items-center gap-2 border-b border-black/60 bg-black/40 p-2">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Поиск пресета…"
          aria-label="Поиск пресетов"
          className="tf-input min-w-0 flex-1"
        />
        <button onClick={onClose} className="fl-winbtn" aria-label="Закрыть меню пресетов">
          ✕
        </button>
      </div>

      <div className="max-h-[62vh] overflow-y-auto py-1">
        {artists.length > 0 && <div className="fl-menu-head">Пресеты артистов</div>}
        {artists.map((a) => {
          const vs = PRESETS.filter((p) => p.owner === a.id && match(p));
          if (!vs.length) return null;
          return (
            <div key={a.id}>
              <div className="flex items-center gap-2 bg-black/20 px-2.5 py-1.5">
                <Chip a={a} />
                <span className="text-[11px] font-bold text-white/85">{a.name}</span>
                <span className="truncate text-[10px] text-[var(--fl-dim)]">{a.tagline}</span>
              </div>
              {vs.map((p) => {
                const o = findOwner(p);
                return (
                  <button key={p.id} className="fl-menu-item pl-8" data-on={p.id === activeId ? "1" : "0"} onClick={() => onSelect(p)}>
                    <span className="text-[11px]">{p.id === activeId ? "●" : "○"}</span>
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <span className="shrink-0 text-[9.5px] text-[var(--fl-dim)]">{p.tags[0]}</span>
                    {o && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: o.colors[0] }} />}
                  </button>
                );
              })}
            </div>
          );
        })}

        {genres.length > 0 && <div className="fl-menu-head mt-1">Жанры</div>}
        {genres.map((g) => {
          const p = PRESETS.find((x) => x.owner === g.id && match(x));
          if (!p) return null;
          return (
            <button key={g.id} className="fl-menu-item" data-on={p.id === activeId ? "1" : "0"} onClick={() => onSelect(p)}>
              <Chip a={g} />
              <span className="min-w-0 flex-1 truncate">
                {g.name} <span className="text-[10px] text-[var(--fl-dim)]">— {p.name}</span>
              </span>
              <span className="shrink-0 text-[9.5px] text-[var(--fl-dim)]">{p.tags[0]}</span>
            </button>
          );
        })}

        {(mine.length > 0 || !query) && <div className="fl-menu-head mt-1">Мои пресеты</div>}
        {mine.map((p) => (
          <button key={p.id} className="fl-menu-item" data-on={p.id === activeId ? "1" : "0"} onClick={() => onSelect(p)}>
            <span className="text-[11px]">{p.id === activeId ? "●" : "○"}</span>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span
              role="button"
              tabIndex={0}
              aria-label={`Удалить ${p.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(p.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation();
                  onDelete(p.id);
                }
              }}
              className="rounded px-1.5 py-0.5 text-[10px] text-[var(--fl-dim)] hover:bg-red-500/25 hover:text-red-300"
            >
              ✕
            </span>
          </button>
        ))}
        {!mine.length && !query && <div className="px-3 py-2 text-[11px] text-[var(--fl-dim)]">Пока пусто — сохраните свой вариант кнопкой «Save».</div>}
        {nothing && <div className="px-3 py-3 text-[11px] text-[var(--fl-dim)]">Ничего не найдено</div>}
      </div>

      <form
        className="flex gap-2 border-t border-black/60 bg-black/40 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onSave(name.trim());
          setName("");
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Название нового пресета"
          aria-label="Название нового пресета"
          className="tf-input min-w-0 flex-1"
        />
        <button type="submit" className="fl-btn on" disabled={!name.trim()}>
          Save as…
        </button>
      </form>
    </div>
  );
}
