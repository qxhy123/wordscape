export type Accent = "uk" | "us";
/** 1–4：新概念英语第一至四册；5–10：标准日本语初级上 … 高级下。 */
export type BookId = number;
export type CourseLang = "en" | "ja";

export interface Sense {
  pos: string;
  zh: string;
  en: string;
}

export interface Example {
  en: string;
  zh: string;
  /** Index of the sense this example shows. */
  s: number;
  /** Recording: "ex"/"ex2" = Word Atlas clip; any other value is a path under the content base. */
  au?: string;
}

/** Per-book lesson sense tags (data/senses/b<n>.json): sentence id → [char offset, word id, sense index]. */
export type SenseTags = Record<string, [number, string, number][]>;

export interface SynItem {
  id: string;
  /** 该义项的词形与词头不同时才有，如瓷器义的 china（词头 China）。 */
  w?: string;
  s: number;
  tag: string;
  zh: string;
  /** 该词的英文说明。 */
  note?: string;
  en: string;
  tr: string;
  /** 补充例句，每项为 [英文, 译文]；en/tr 仍是第 1 句。 */
  more?: [string, string][];
}

/** [词条 id, 填入空格的词形, 1 可填 / 0 不可填] */
export type SynOpt = [string, string, 0 | 1];

export interface SynSwap {
  en: string;
  tr: string;
  opts: SynOpt[];
  why: string;
}

export interface SynGroup {
  id: string;
  core: string;
  pick: string;
  /** 英文口诀。 */
  pickEn?: string;
  items: SynItem[];
  swaps: SynSwap[];
  /** 只差英美拼写的重复组才有：仅在这些词条的卡上显示，如 behavior/conduct 只给 behavior。 */
  only?: string[];
}

export const MEDIA = { img: 1, uk: 2, us: 4, ex: 8, ex2: 16 } as const;

export interface Entry {
  id: string;
  w: string;
  uk: string;
  us: string;
  senses: Sense[];
  ex: Example[];
  col: string[];
  fam: string[];
  syn: string[];
  ant: string[];
  tip: string;
  cefr: string;
  topic: string;
  note?: string;
  /** Media bit flags, see MEDIA. */
  m: number;
  /** Original word-atlas id when enriched from Word Atlas (used to build media URLs). */
  atlasId?: string;
  /** The Word Atlas clip says another word form; use the clip recorded for this headword. */
  ownAudio?: true;
  /** Book numbers (1..4) in which this word appears in official NCE vocabulary. */
  books: BookId[];
  /** Lesson unit ids (e.g. "b2-01") where this word is taught. */
  units: string[];
  media?: { img?: string | null; uk?: string | null; us?: string | null; ex?: string | null; ex2?: string | null };
}

export interface WordRef {
  id: string;
  word: string;
  zh: string;
  more?: string;
  ipa: string;
  /** Index into atlas.cefr (0..3 = NCE Books 1–4, 4..9 = IELTS CEFR A1–C2). */
  cefr: number;
  /** Index into atlas.topics. */
  topic: number;
  media: number;
  order: number;
  atlasId?: string;
  ownAudio?: true;
  books: BookId[];
  units: string[];
}

export interface BookGroup {
  id: string;
  title: string;
  from: number;
  to: number;
  note?: string;
}

export interface BookMeta {
  id: BookId;
  title: string;
  enTitle: string;
  zhSubtitle: string;
  level: string;
  cefrBand: string;
  tagline: string;
  description: string;
  unitCount: number;
  lessonTotal: number;
  vocabCount: number;
  groups: BookGroup[];
  lang?: CourseLang;
}

export interface LessonLine {
  t: number;
  end: number;
  /** 原文（日语课文同样放在 en 字段）。 */
  en: string;
  zh: string;
  /** 原阅读器句子 ID，例如 L01-S003。 */
  sid?: string;
  /** 逐句录音，相对站点根目录。 */
  audio?: string;
  /** 第一册偶数课的句型示范。 */
  pattern?: boolean;
}

export interface UnitSummary {
  id: string; // e.g. "b1-01", "b2-01"
  book: BookId;
  num: number; // 1-based within book
  lessonLabel: string; // "Lesson 1–2" or "Lesson 1"
  lessonFrom: number;
  lessonTo: number;
  titleEn: string;
  titleZh: string;
  questionEn?: string;
  questionZh?: string;
  lineCount: number;
  duration: number;
  vocab: string[]; // word ids
  hasNotes: boolean;
  audio: string; // relative path in wychl/nce repo, e.g. "us/NCE2/01.A Private Conversation.mp3"
  /** When true, every line carries its own per-sentence MP3 (`line.audio`). */
  sentenceAudio?: boolean;
  /** 原阅读器课号，例如 L01。 */
  lessonId?: string;
  lang?: CourseLang;
}

export interface LessonUnit extends UnitSummary {
  lines: LessonLine[];
  notes: string; // markdown grammar & phrase notes
}

export interface Atlas {
  id: string;
  name: string;
  kind: "open" | "private";
  count: number;
  examples: number;
  illustrated: number;
  /** Topics (shared with word-atlas Galaxy & filters): [slug, zhLabel]. */
  topics: [string, string][];
  /** Level labels: ["第一册".."第四册", "A1".."C2"] (0..3 NCE books, 4..9 IELTS expansion). */
  cefr: string[];
  words: WordRef[];
  byId: Map<string, WordRef>;
  byWord: Map<string, WordRef>;
  books: BookMeta[];
  booksById: Map<BookId, BookMeta>;
  units: UnitSummary[];
  unitsById: Map<string, UnitSummary>;
  unitsByBook: Map<BookId, UnitSummary[]>;
  entry: (id: string) => Promise<Entry>;
  peek: (id: string) => Entry | undefined;
  lesson: (unitId: string) => Promise<LessonUnit>;
  peekLesson: (unitId: string) => LessonUnit | undefined;
  img: (ref: WordRef | Entry, size?: "thumb" | "full") => string | null;
  audio: (ref: WordRef | Entry, kind: "uk" | "us") => string | null;
  exampleAudio: (entry: Entry, ex: Example) => string | null;
}
