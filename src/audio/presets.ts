// ─────────────────────────────────────────────────────────────
// Модель параметров плагина, гаммы и библиотека пресетов
// ─────────────────────────────────────────────────────────────

export type ScaleId =
  | "chromatic"
  | "major"
  | "minor"
  | "pentMinor"
  | "pentMajor"
  | "harmMinor"
  | "phrygian"
  | "dorian"
  | "custom";

export const SCALES: Record<ScaleId, { name: string; steps: number[] }> = {
  chromatic: { name: "Хроматическая", steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  major: { name: "Мажор", steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: "Минор", steps: [0, 2, 3, 5, 7, 8, 10] },
  pentMinor: { name: "Пентатоника минор", steps: [0, 3, 5, 7, 10] },
  pentMajor: { name: "Пентатоника мажор", steps: [0, 2, 4, 7, 9] },
  harmMinor: { name: "Гарм. минор", steps: [0, 2, 3, 5, 7, 8, 11] },
  phrygian: { name: "Фригийский", steps: [0, 1, 3, 5, 7, 8, 10] },
  dorian: { name: "Дорийский", steps: [0, 2, 3, 5, 7, 9, 10] },
  custom: { name: "Своя (по клавишам)", steps: [] },
};

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export interface Params {
  // Тональность
  key: number;
  scale: ScaleId;
  custom: boolean[];
  // Коррекция высоты
  retune: number; // мс, 0 = мгновенно (hard-tune)
  amount: number; // %
  flex: number; // допуск в центах, внутри него вокал не трогаем
  transpose: number; // полутоны, до квантования
  // Слои / гармонии
  h1Int: number;
  h1Lvl: number;
  h2Int: number;
  h2Lvl: number;
  width: number;
  // Вход и тембр
  inGain: number;
  lowCut: number;
  eqLow: number;
  eqMud: number;
  eqMid: number;
  eqPres: number;
  eqAir: number;
  deEss: number;
  drive: number;
  crush: number;
  comp: number;
  // Пространство
  chorus: number;
  delayTime: number;
  delayFb: number;
  delayTone: number;
  delayMix: number;
  revMix: number;
  revDecay: number;
  revPre: number;
  revDamp: number;
  // Выход
  out: number;
}

export type PresetParams = Omit<Params, "key" | "custom">;

export const BASE: PresetParams = {
  scale: "minor",
  retune: 20,
  amount: 100,
  flex: 0,
  transpose: 0,
  h1Int: 12,
  h1Lvl: 0,
  h2Int: 7,
  h2Lvl: 0,
  width: 65,
  inGain: 0,
  lowCut: 100,
  eqLow: 0,
  eqMud: 0,
  eqMid: 0,
  eqPres: 0,
  eqAir: 0,
  deEss: 25,
  drive: 0,
  crush: 0,
  comp: 45,
  chorus: 0,
  delayTime: 320,
  delayFb: 25,
  delayTone: 5500,
  delayMix: 0,
  revMix: 10,
  revDecay: 1.8,
  revPre: 20,
  revDamp: 7000,
  out: 0,
};

export const DEFAULT_PARAMS: Params = {
  ...BASE,
  key: 9, // A
  custom: Array.from({ length: 12 }, () => true),
};

export function scaleMask(key: number, scale: ScaleId, custom: boolean[]): boolean[] {
  if (scale === "custom") return custom.slice();
  const mask = Array.from({ length: 12 }, () => false);
  SCALES[scale].steps.forEach((s) => {
    mask[(key + s) % 12] = true;
  });
  return mask;
}

// ─────────────────────────────────────────────────────────────
// Артисты и жанры
// ─────────────────────────────────────────────────────────────

export interface Artist {
  id: string;
  name: string;
  initials: string;
  tagline: string;
  colors: [string, string];
}

export interface Preset {
  id: string;
  group: "artist" | "genre" | "user";
  owner: string; // id артиста / жанра
  name: string;
  desc: string;
  tags: string[];
  params: PresetParams;
}

export const ARTISTS: Artist[] = [
  { id: "travis", name: "Travis Scott", initials: "TS", tagline: "Hard-tune, огромный зал, октавные слои", colors: ["#f97316", "#7c2d12"] },
  { id: "kanye", name: "Kanye West", initials: "KW", tagline: "Холодный робот 808s → сырой DONDA", colors: ["#cbd5e1", "#475569"] },
  { id: "yeat", name: "Yeat", initials: "YT", tagline: "Melodic rage: колокольчики, дисторшн, слои", colors: ["#a3e635", "#3f6212"] },
  { id: "madk1d", name: "madk1d", initials: "MK", tagline: "Digicore / hyperpop: яркий, поднятый, глитч", colors: ["#f472b6", "#7e22ce"] },
  { id: "villain", name: "Villain", initials: "VL", tagline: "Тёмный кинематографичный вокал", colors: ["#ef4444", "#450a0a"] },
];

export const GENRES: Artist[] = [
  { id: "trap", name: "Trap", initials: "TR", tagline: "Мелодичный трэп", colors: ["#fb923c", "#9a3412"] },
  { id: "rage", name: "Rage", initials: "RG", tagline: "Жёсткий, дисторшн, короткий реверб", colors: ["#a3e635", "#14532d"] },
  { id: "hyperpop", name: "Hyperpop", initials: "HP", tagline: "Поднятый питч, блеск, хаос", colors: ["#f0abfc", "#86198f"] },
  { id: "emo", name: "Emo / Plug", initials: "EM", tagline: "Мечтательный, хорус, дилей", colors: ["#93c5fd", "#1e3a8a"] },
  { id: "rnb", name: "R&B", initials: "RB", tagline: "Тёплый, мягкий, гармонии", colors: ["#fcd34d", "#92400e"] },
  { id: "pop", name: "Pop", initials: "PP", tagline: "Чисто, ярко, плотно", colors: ["#67e8f9", "#155e75"] },
  { id: "drill", name: "Drill", initials: "DR", tagline: "Тёмный, сухой, плотный", colors: ["#94a3b8", "#1e293b"] },
  { id: "phonk", name: "Phonk", initials: "PH", tagline: "Lo-fi, мрачный, демонический", colors: ["#c084fc", "#3b0764"] },
  { id: "cloud", name: "Cloud", initials: "CL", tagline: "Воздушный, огромный реверб", colors: ["#a5f3fc", "#164e63"] },
  { id: "tpain", name: "Hard-Tune", initials: "TP", tagline: "Классический эффект T-Pain", colors: ["#4ade80", "#14532d"] },
  { id: "choir", name: "Хор", initials: "CH", tagline: "Гармонайзер: терция и квинта", colors: ["#fda4af", "#881337"] },
  { id: "natural", name: "Natural", initials: "NT", tagline: "Прозрачная коррекция", colors: ["#d4d4d8", "#3f3f46"] },
  { id: "lofi", name: "Lo-Fi", initials: "LF", tagline: "Спальня, винил, плавающий хорус", colors: ["#fdba74", "#7c2d12"] },
];

const P = (over: Partial<PresetParams>): PresetParams => ({ ...BASE, ...over });

export const PRESETS: Preset[] = [
  // ───────────── Travis Scott ─────────────
  {
    id: "travis-utopia",
    group: "artist",
    owner: "travis",
    name: "Utopia / Astro",
    desc: "Ретюн 0–5 мс, тёмный большой зал 3+ с с предзадержкой, слои октава вверх/вниз, пинг-понг дилей (¼ с точкой), плотная компрессия.",
    tags: ["hard-tune", "hall 3s", "octave layers", "ping-pong"],
    params: P({
      retune: 3, h1Int: 12, h1Lvl: 24, h2Int: -12, h2Lvl: 20, width: 75, lowCut: 110,
      eqLow: 1, eqMud: -3, eqPres: 2.5, eqAir: 3, deEss: 30, drive: 28, comp: 65, chorus: 35,
      delayTime: 321, delayFb: 28, delayTone: 5200, delayMix: 18,
      revMix: 32, revDecay: 3.2, revPre: 40, revDamp: 6500,
    }),
  },
  {
    id: "travis-highest",
    group: "artist",
    owner: "travis",
    name: "Highest in the Room",
    desc: "Чуть мягче по ретюну, огромный 3.8 с реверб, лёгкая насыщенность — «тёплый космос» без грязи.",
    tags: ["dreamy", "long reverb", "warm"],
    params: P({
      retune: 6, h1Int: 12, h1Lvl: 16, h2Int: -12, h2Lvl: 14, width: 70, lowCut: 110,
      eqMud: -3, eqPres: 2, eqAir: 4, deEss: 30, drive: 15, comp: 55, chorus: 25,
      delayTime: 321, delayFb: 30, delayTone: 5200, delayMix: 20,
      revMix: 36, revDecay: 3.8, revPre: 45, revDamp: 6000,
    }),
  },
  {
    id: "travis-goosebumps",
    group: "artist",
    owner: "travis",
    name: "Goosebumps",
    desc: "Припев утоплен в хорусе и пластине, дилей выведен вперёд, куплет суше.",
    tags: ["chorus", "plate", "delay forward"],
    params: P({
      retune: 5, h1Int: 12, h1Lvl: 20, h2Int: 7, h2Lvl: 14, lowCut: 110,
      eqMud: -3, eqPres: 2, eqAir: 3, drive: 25, comp: 60, chorus: 60,
      delayTime: 321, delayFb: 36, delayTone: 5500, delayMix: 26,
      revMix: 26, revDecay: 1.8, revPre: 25, revDamp: 7500,
    }),
  },
  {
    id: "travis-adlib",
    group: "artist",
    owner: "travis",
    name: "Adlibs (Straight Up)",
    desc: "Эффект для эдлибов: грязная октава вниз, поднятая вверх, длинные дилеи и огромный хвост.",
    tags: ["adlibs", "octave down", "long echo"],
    params: P({
      retune: 0, h1Int: -12, h1Lvl: 35, h2Int: 12, h2Lvl: 22, width: 85, lowCut: 140,
      eqMud: -3, eqPres: 3, eqAir: 3, drive: 40, crush: 6, comp: 70, chorus: 30,
      delayTime: 428, delayFb: 40, delayTone: 4800, delayMix: 30,
      revMix: 38, revDecay: 3.5, revPre: 35, revDamp: 5500,
    }),
  },

  // ───────────── Kanye West ─────────────
  {
    id: "kanye-808s",
    group: "artist",
    owner: "kanye",
    name: "808s & Heartbreak",
    desc: "Мгновенный ретюн, холодный «роботизированный» тембр, лёгкая перегрузка, пластина 1.7 с с предзадержкой 30 мс.",
    tags: ["retune 0", "cold", "plate 1.7s"],
    params: P({
      retune: 0, lowCut: 90, eqMud: -3, eqPres: 2.5, eqAir: 2, deEss: 25, drive: 38, comp: 55,
      delayTime: 285, delayFb: 30, delayTone: 4500, delayMix: 14,
      revMix: 22, revDecay: 1.7, revPre: 30, revDamp: 6000,
    }),
  },
  {
    id: "kanye-runaway",
    group: "artist",
    owner: "kanye",
    name: "Runaway (аутро)",
    desc: "Ретюн 0 и «куча дилея»: длинные повторы тонут в плите, лёгкая октава вниз для тяжести.",
    tags: ["retune 0", "echo", "drama"],
    params: P({
      retune: 0, h1Int: -12, h1Lvl: 10, lowCut: 90, eqMud: -3, eqPres: 1.5, eqAir: 1, drive: 48,
      comp: 60, chorus: 8,
      delayTime: 380, delayFb: 42, delayTone: 4000, delayMix: 32,
      revMix: 26, revDecay: 2.2, revPre: 30, revDamp: 5500,
    }),
  },
  {
    id: "kanye-yeezus",
    group: "artist",
    owner: "kanye",
    name: "Yeezus (грязный)",
    desc: "Сухой, агрессивный, пережжённый: жёсткая насыщенность, немного кранча, почти без пространства.",
    tags: ["dry", "distorted", "aggressive"],
    params: P({
      retune: 25, flex: 12, amount: 75, lowCut: 130, eqMud: -4, eqPres: 4, eqAir: 0, deEss: 40,
      drive: 72, crush: 14, comp: 75, revMix: 6, revDecay: 0.6, revPre: 5, revDamp: 4000,
    }),
  },
  {
    id: "kanye-donda",
    group: "artist",
    owner: "kanye",
    name: "DONDA (raw / хор)",
    desc: "Медленный неточный ретюн для «сырого» ощущения, госпел-гармонии терция+квинта, воздух прижат.",
    tags: ["gospel", "raw", "harmony"],
    params: P({
      retune: 60, flex: 15, amount: 85, h1Int: 4, h1Lvl: 26, h2Int: 7, h2Lvl: 26, width: 70,
      eqLow: 2, eqMud: -2, eqPres: 2, eqAir: -1, drive: 12, comp: 50, chorus: 20,
      revMix: 28, revDecay: 2.6, revPre: 28, revDamp: 5000,
    }),
  },

  // ───────────── Yeat ─────────────
  {
    id: "yeat-lyfe",
    group: "artist",
    owner: "yeat",
    name: "Lyfë (melodic rage)",
    desc: "Ретюн 5–10 мс, слои +5 и +7 полутонов (-8 дБ), насыщение 50%, лёгкий кранч, тёмная пластина 2 с, компрессия «в хлам».",
    tags: ["melodic rage", "layers +5/+7", "bit-crush"],
    params: P({
      retune: 8, flex: 15, h1Int: 5, h1Lvl: 38, h2Int: 7, h2Lvl: 38, width: 60, lowCut: 115,
      eqMud: -3, eqPres: 3, eqAir: 3, deEss: 45, drive: 52, crush: 12, comp: 82, chorus: 20,
      delayTime: 321, delayFb: 22, delayTone: 4500, delayMix: 10,
      revMix: 22, revDecay: 2.0, revPre: 15, revDamp: 4500,
    }),
  },
  {
    id: "yeat-2alive",
    group: "artist",
    owner: "yeat",
    name: "2 Alivë (blown-out)",
    desc: "Статичный робот: ретюн 0, мощный дисторшн, кранч, октавы вниз/вверх — «взорванный» вокал.",
    tags: ["static", "blown-out", "retune 0"],
    params: P({
      retune: 0, h1Int: -12, h1Lvl: 30, h2Int: 12, h2Lvl: 20, width: 55, lowCut: 130,
      eqMud: -3, eqPres: 4, eqAir: 3, deEss: 55, drive: 85, crush: 30, comp: 90, chorus: 15,
      delayMix: 8, revMix: 16, revDecay: 1.2, revPre: 10, revDamp: 4000,
    }),
  },
  {
    id: "yeat-talk",
    group: "artist",
    owner: "yeat",
    name: "Talk (мелодичный)",
    desc: "Жёстче ретюн, но меньше дисторшна: более певучая версия с терцией и квинтой сверху.",
    tags: ["melodic", "hard-tune", "lighter drive"],
    params: P({
      retune: 5, h1Int: 7, h1Lvl: 35, h2Int: 5, h2Lvl: 25, width: 65, lowCut: 115,
      eqMud: -3, eqPres: 3, eqAir: 3, deEss: 40, drive: 40, crush: 8, comp: 75, chorus: 18,
      delayTime: 321, delayFb: 24, delayTone: 4800, delayMix: 12,
      revMix: 20, revDecay: 1.8, revPre: 15, revDamp: 5000,
    }),
  },

  // ───────────── madk1d ─────────────
  {
    id: "madk-digicore",
    group: "artist",
    owner: "madk1d",
    name: "Digicore (hyperpop)",
    desc: "Питч +5 полутонов, затем ретюн 0, слои +12 и +7, много верха, кранч, широкий хорус и пластина с модулированным дилеем 1/8.",
    tags: ["pitch +5", "air", "chorus", "crush"],
    params: P({
      retune: 0, transpose: 5, h1Int: 12, h1Lvl: 30, h2Int: 7, h2Lvl: 26, width: 90, lowCut: 170,
      eqLow: -2, eqMud: -4, eqPres: 3, eqAir: 7, deEss: 40, drive: 45, crush: 18, comp: 85, chorus: 55,
      delayTime: 214, delayFb: 26, delayTone: 7000, delayMix: 18,
      revMix: 24, revDecay: 2.0, revPre: 15, revDamp: 9000,
    }),
  },
  {
    id: "madk-rage",
    group: "artist",
    owner: "madk1d",
    name: "Rage (агрессия)",
    desc: "Сухой, злой, плотный: ретюн 0, мощный дисторшн, тёмный короткий реверб, слои октавой.",
    tags: ["rage", "short dark verb", "drive"],
    params: P({
      retune: 0, transpose: 2, h1Int: -12, h1Lvl: 24, h2Int: 12, h2Lvl: 20, width: 60, lowCut: 160,
      eqMud: -3, eqPres: 4, eqAir: 3, deEss: 50, drive: 66, crush: 15, comp: 88, chorus: 15,
      delayTime: 214, delayFb: 18, delayMix: 8,
      revMix: 12, revDecay: 0.9, revPre: 8, revDamp: 3800,
    }),
  },
  {
    id: "madk-sped",
    group: "artist",
    owner: "madk1d",
    name: "Pitched-up (высокий)",
    desc: "Питч +8 полутонов с сохранением тембра: голос выше и ярче, лёгкий кранч, воздух и плавающий хорус.",
    tags: ["pitch +8", "bright", "sped-up"],
    params: P({
      retune: 0, transpose: 8, h1Int: 12, h1Lvl: 22, h2Int: 7, h2Lvl: 18, width: 80, lowCut: 200,
      eqMud: -5, eqPres: 3, eqAir: 6, drive: 30, crush: 8, comp: 75, chorus: 40,
      delayTime: 214, delayFb: 22, delayTone: 7000, delayMix: 14,
      revMix: 20, revDecay: 1.6, revPre: 10, revDamp: 8500,
    }),
  },

  // ───────────── Villain ─────────────
  {
    id: "villain-dark",
    group: "artist",
    owner: "villain",
    name: "Dark Trap (тёмный)",
    desc: "Питч вниз, гарм. минор, угрожающая октава вниз, приглушённый верх, длинная тёмная пластина и глухой дилей.",
    tags: ["dark", "harm. minor", "octave down"],
    params: P({
      scale: "harmMinor", retune: 10, flex: 5, transpose: -2, h1Int: -12, h1Lvl: 38, h2Int: 7, h2Lvl: 14, width: 65,
      lowCut: 90, eqLow: 3, eqMud: -2, eqPres: 1.5, eqAir: -4, deEss: 30, drive: 32, comp: 68, chorus: 18,
      delayTime: 400, delayFb: 35, delayTone: 3000, delayMix: 14,
      revMix: 26, revDecay: 2.8, revPre: 30, revDamp: 3500,
    }),
  },
  {
    id: "villain-pop",
    group: "artist",
    owner: "villain",
    name: "Dark Pop (кинематограф)",
    desc: "Яркий и интенсивный тёмный поп: умеренный ретюн, блестящий верх, слои октавой и квинтой, атмосферный реверб.",
    tags: ["dark pop", "cinematic", "bright"],
    params: P({
      retune: 15, flex: 8, amount: 90, h1Int: 12, h1Lvl: 18, h2Int: 7, h2Lvl: 22, width: 65, lowCut: 100,
      eqLow: 1, eqMud: -2, eqPres: 2.5, eqAir: 5, deEss: 35, drive: 18, comp: 55, chorus: 30,
      delayTime: 340, delayFb: 28, delayTone: 5500, delayMix: 14,
      revMix: 28, revDecay: 2.4, revPre: 30, revDamp: 7000,
    }),
  },

  // ───────────── Жанры ─────────────
  {
    id: "g-trap",
    group: "genre",
    owner: "trap",
    name: "Melodic Trap",
    desc: "Быстрый ретюн 12 мс, пентатоника минор, мягкая компрессия, умеренный реверб и дилей.",
    tags: ["retune 12", "pent. minor"],
    params: P({
      scale: "pentMinor", retune: 12, flex: 5, h1Int: 12, h1Lvl: 14, lowCut: 100, eqMud: -2, eqPres: 2, eqAir: 2,
      drive: 15, comp: 60, chorus: 10, delayTime: 300, delayFb: 25, delayMix: 10, revMix: 18, revDecay: 1.6, revPre: 20,
    }),
  },
  {
    id: "g-rage",
    group: "genre",
    owner: "rage",
    name: "Rage",
    desc: "Ретюн 0, дисторшн в тракте, фаст-компрессия, короткий тёмный реверб, слои октавой.",
    tags: ["retune 0", "distortion"],
    params: P({
      retune: 0, h1Int: 12, h1Lvl: 25, h2Int: -12, h2Lvl: 20, width: 60, lowCut: 150, eqMud: -3, eqPres: 4, eqAir: 3,
      deEss: 50, drive: 62, crush: 12, comp: 85, revMix: 12, revDecay: 0.9, revPre: 8, revDamp: 3800,
    }),
  },
  {
    id: "g-hyperpop",
    group: "genre",
    owner: "hyperpop",
    name: "Hyperpop",
    desc: "Питч +4, ретюн 0, слои +12/+7, огромный верх, кранч и хорус.",
    tags: ["pitch +4", "retune 0", "air"],
    params: P({
      scale: "major", retune: 0, transpose: 4, h1Int: 12, h1Lvl: 32, h2Int: 7, h2Lvl: 28, width: 95, lowCut: 160,
      eqMud: -3, eqPres: 3, eqAir: 8, drive: 40, crush: 22, comp: 85, chorus: 60,
      delayTime: 214, delayFb: 30, delayTone: 8000, delayMix: 20, revMix: 26, revDecay: 2.2, revPre: 12, revDamp: 10000,
    }),
  },
  {
    id: "g-emo",
    group: "genre",
    owner: "emo",
    name: "Emo / Plug",
    desc: "Мечтательно: ретюн 20 мс, хорус, длинные тёплые повторы.",
    tags: ["dreamy", "chorus"],
    params: P({
      retune: 20, flex: 8, h1Int: 7, h1Lvl: 18, h2Int: 12, h2Lvl: 14, width: 75, eqLow: 1, eqMud: -2, eqPres: 1.5, eqAir: 3,
      drive: 12, comp: 55, chorus: 40, delayTime: 340, delayFb: 36, delayTone: 4500, delayMix: 22,
      revMix: 30, revDecay: 2.8, revPre: 30, revDamp: 5500,
    }),
  },
  {
    id: "g-rnb",
    group: "genre",
    owner: "rnb",
    name: "R&B",
    desc: "Мягкая коррекция 55 мс с Flex, дорийский лад, терция+квинта, тёплый низ и воздух.",
    tags: ["smooth", "dorian", "harmony"],
    params: P({
      scale: "dorian", retune: 55, flex: 25, amount: 85, h1Int: 4, h1Lvl: 28, h2Int: 7, h2Lvl: 28, width: 70,
      lowCut: 90, eqLow: 2, eqMud: -2, eqPres: 1.5, eqAir: 3, drive: 8, comp: 45, chorus: 25,
      revMix: 22, revDecay: 1.9, revPre: 25, revDamp: 7500,
    }),
  },
  {
    id: "g-pop",
    group: "genre",
    owner: "pop",
    name: "Pop",
    desc: "Мажор, ретюн 25 мс, яркое присутствие, дубль октавой и лёгкий дилей 1/8.",
    tags: ["major", "bright", "clean"],
    params: P({
      scale: "major", retune: 25, flex: 10, h1Int: 12, h1Lvl: 12, lowCut: 90, eqMud: -2, eqPres: 2.5, eqAir: 4,
      drive: 6, comp: 55, chorus: 15, delayTime: 250, delayFb: 20, delayMix: 10, revMix: 16, revDecay: 1.4, revPre: 18, revDamp: 9000,
    }),
  },
  {
    id: "g-drill",
    group: "genre",
    owner: "drill",
    name: "Drill",
    desc: "Тёмный и сухой: ретюн 10 мс, октава вниз, плотная компрессия, короткий приглушённый реверб.",
    tags: ["dark", "dry", "tight"],
    params: P({
      retune: 10, h1Int: -12, h1Lvl: 22, lowCut: 120, eqLow: 2, eqMud: -3, eqPres: 2, eqAir: 0,
      drive: 28, comp: 75, revMix: 10, revDecay: 0.8, revPre: 8, revDamp: 4000,
    }),
  },
  {
    id: "g-phonk",
    group: "genre",
    owner: "phonk",
    name: "Phonk",
    desc: "Lo-fi, прижатый верх, кранч, демоническая октава вниз, мрачный реверб и дилей.",
    tags: ["lo-fi", "demonic", "dark verb"],
    params: P({
      retune: 8, h1Int: -12, h1Lvl: 35, lowCut: 110, eqMud: -2, eqPres: 2, eqAir: -6, deEss: 20,
      drive: 55, crush: 22, comp: 70, delayTime: 360, delayFb: 36, delayTone: 3000, delayMix: 22,
      revMix: 30, revDecay: 3.5, revPre: 20, revDamp: 3000,
    }),
  },
  {
    id: "g-cloud",
    group: "genre",
    owner: "cloud",
    name: "Cloud / Ambient",
    desc: "Медленная коррекция, ангельские слои +12/+7, 5.5 с реверба, длинные повторы.",
    tags: ["airy", "huge reverb"],
    params: P({
      scale: "pentMinor", retune: 90, flex: 20, amount: 80, h1Int: 12, h1Lvl: 30, h2Int: 7, h2Lvl: 30, width: 90,
      lowCut: 110, eqMud: -3, eqAir: 4, drive: 5, comp: 40, chorus: 55,
      delayTime: 480, delayFb: 45, delayTone: 5000, delayMix: 28, revMix: 45, revDecay: 5.5, revPre: 40, revDamp: 7000,
    }),
  },
  {
    id: "g-tpain",
    group: "genre",
    owner: "tpain",
    name: "Hard-Tune (T-Pain)",
    desc: "Классический эффект: ретюн 0, 100%, без Flex, мажор — ступенчатый «роботизированный» голос.",
    tags: ["retune 0", "classic"],
    params: P({
      scale: "major", retune: 0, flex: 0, lowCut: 90, eqMud: -2, eqPres: 2, eqAir: 2, drive: 10, comp: 50, chorus: 15,
      delayTime: 280, delayFb: 20, delayMix: 8, revMix: 14, revDecay: 1.2, revPre: 12,
    }),
  },
  {
    id: "g-choir",
    group: "genre",
    owner: "choir",
    name: "Хор / Harmonizer",
    desc: "Два параллельных голоса в гамме (терция и квинта), широкая панорама — «вокальный синт».",
    tags: ["harmony", "wide"],
    params: P({
      scale: "major", retune: 15, h1Int: 4, h1Lvl: 55, h2Int: 7, h2Lvl: 55, width: 90, lowCut: 100,
      eqMud: -2, eqPres: 1.5, eqAir: 3, drive: 5, comp: 50, chorus: 30, revMix: 24, revDecay: 2.2, revPre: 20,
    }),
  },
  {
    id: "g-natural",
    group: "genre",
    owner: "natural",
    name: "Natural / Transparent",
    desc: "Почти незаметная коррекция: медленно, 70% и широкий Flex.",
    tags: ["subtle", "transparent"],
    params: P({
      scale: "chromatic", retune: 100, flex: 30, amount: 70, lowCut: 80, eqMud: -1, eqPres: 1, eqAir: 1.5,
      deEss: 20, comp: 35, revMix: 6, revDecay: 0.8, revPre: 10,
    }),
  },
  {
    id: "g-lofi",
    group: "genre",
    owner: "lofi",
    name: "Lo-Fi / Bedroom",
    desc: "Спальня: прижатый верх, лёгкий кранч, плавающий хорус и мягкий реверб.",
    tags: ["lo-fi", "wobble", "soft"],
    params: P({
      retune: 40, flex: 10, lowCut: 200, eqLow: 1, eqMud: -2, eqPres: 0, eqAir: -5, drive: 20, crush: 15, comp: 50,
      chorus: 45, delayTime: 380, delayFb: 30, delayTone: 3500, delayMix: 12, revMix: 18, revDecay: 1.6, revPre: 15, revDamp: 4500,
    }),
  },
];

export function findOwner(preset: Preset): Artist | undefined {
  if (preset.group === "artist") return ARTISTS.find((a) => a.id === preset.owner);
  if (preset.group === "genre") return GENRES.find((g) => g.id === preset.owner);
  return undefined;
}

export const PRESET_KEYS = Object.keys(BASE) as (keyof PresetParams)[];

export function extractPreset(p: Params): PresetParams {
  const out = {} as Record<string, unknown>;
  PRESET_KEYS.forEach((k) => {
    out[k] = p[k];
  });
  return out as unknown as PresetParams;
}

export function sameAsPreset(p: Params, preset: PresetParams): boolean {
  return PRESET_KEYS.every((k) => p[k] === preset[k]);
}
