// 标准日本语 N5–N1 词汇工具的数据类型（原 japanese/vocab/data/*.js）。

export type Level = "N5" | "N4" | "N3" | "N2" | "N1";

export interface VocabWord {
  id: string;
  word: string;
  reading: string;
  romaji: string;
  level: Level;
  meanings: string[];
  pos: string;
  books: string[];
  forms?: string[];
}

export interface VocabMeta {
  total: number;
  levels: Level[];
  counts: Record<string, number>;
  generated?: string;
}

export interface AudioEntry {
  path: string;
  duration?: number;
  label?: string;
  source?: string;
  failed?: boolean;
}

export interface AudioIndex {
  schemaVersion?: number;
  generatedAt?: string;
  counts?: Record<string, number>;
  entries: Record<string, AudioEntry>;
}

export interface KanjiWord {
  e: string;
  r: string;
  c: string;
}

export interface KanjiEntry {
  on?: string[];
  kun?: string[];
  en?: string[];
  frequency?: number;
  words?: KanjiWord[];
}

export type KanjiIndex = Record<string, KanjiEntry>;
export type ImageIndex = Record<string, string>;

export interface Example {
  j: string;
  c: string;
  b?: string;
  l?: string;
  s?: string;
  a?: string;
  k: number;
  t?: string;
}

export type ExampleIndex = Record<string, Example[]>;

/** [日文, 中文译文, 句中被讲词的实际词形]；高亮词形在句中第一次出现的位置。 */
export type JSynExample = [string, string, string];

export interface JSynItem {
  /** 词条 id，如 n5-1420490；x- 开头表示词库没有这个词，没有词卡可跳。 */
  id: string;
  w: string;
  r: string;
  tag: string;
  zh: string;
  /** 日文说明，被讲的词用一对星号标出。 */
  note: string;
  ex: JSynExample[];
}

/** [词条 id, 填入空格的词形, 1 可填 / 0 不可填] */
export type JSynOpt = [string, string, 0 | 1];

export interface JSynSwap {
  /** 含且只含一个 ___ 的日文题面。 */
  j: string;
  tr: string;
  opts: JSynOpt[];
  why: string;
}

export interface JSynGroup {
  id: string;
  core: string;
  pick: string;
  /** 日文口诀，星号同 note。 */
  pickJa: string;
  items: JSynItem[];
  swaps: JSynSwap[];
}

/** 标日每课匹配到的词条（原 data/lessons/<book>-<lesson>.js）。 */
export interface LessonVocabWord {
  id: string;
  w: string;
  r: string;
  zh: string;
  lv: Level;
  pos: string;
  a?: string;
  s?: string[];
  core?: number;
  /** 插画 key。 */
  i?: string;
  /** 课文里出现的活用形（如 ["休みました"]）。 */
  f?: string[];
}

export interface LessonVocab {
  book: string;
  lesson: string;
  words: LessonVocabWord[];
}

export interface ReadingParagraph {
  j: string;
  c?: string;
  speaker?: string;
  kind?: string;
}

export interface ReadingBook {
  id: string;
  title: string;
  level: string;
  lessons: number;
  passages: number;
}

export interface ReadingPassage {
  id: string;
  book: string;
  bookTitle: string;
  level: string;
  lesson: string;
  lessonLabel: string;
  lessonTitle: string;
  title: string;
  section?: string;
  chars: number;
  minutes: number;
  excerpt: string;
  paragraphs: ReadingParagraph[];
}

export interface ReadingData {
  schemaVersion?: number;
  books: ReadingBook[];
  passages: ReadingPassage[];
}

export type CardStatus = "new" | "learning" | "mastered" | "saved";

export interface VocabCard {
  id: string;
  introduced: string | null;
  stage: number;
  ease: number;
  interval: number;
  due: string;
  reps: number;
  lapses: number;
  correct: number;
  wrong: number;
  last: string | null;
  lastMode: string | null;
  saved: boolean;
}

export interface DayHistory {
  reviews: number;
  correct: number;
  newWords: number;
  firstTotal: number;
  firstCorrect: number;
  seconds: number;
}

export interface TypingRecord {
  at: number;
  mode: string;
  source: string;
  level?: string;
  wpm: number;
  accuracy: number;
  items: number;
}

export interface VocabSettings {
  newPerDay: number;
  level: Level;
  rate: number;
  autoSpeak: boolean;
  autoNext: boolean;
  theme: string;
  headingFont: string;
  route: "level" | "book";
  targetLevel: string;
  targetDate: string;
  autoPlan: boolean;
  retention: number;
  voice: "audio" | "browser";
  artStyle: "new" | "classic";
  recallFirst: boolean;
  uiSfx: boolean;
  dailySplash: boolean;
}

export interface VocabStoreState {
  settings: VocabSettings;
  hints: { dismissed: string[] };
  splash: string;
  cards: Record<string, VocabCard>;
  history: Record<string, DayHistory>;
  practice: {
    best: Record<string, number>;
    history: unknown[];
    typing: TypingRecord[];
  };
  reading: Record<string, { read: boolean; at?: string }>;
}
