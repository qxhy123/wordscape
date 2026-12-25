/* 日语工具（五十音、课文汉字、常用表达）共享类型。 */

export interface KanaWord {
  japanese: string;
  reading: string;
  chinese: string;
}

export interface KanaItem {
  id: string;
  hiragana: string;
  katakana: string;
  romaji: string;
  aliases?: string[];
  row: string;
  group: string;
  audioText?: string;
  hint: string;
  word: KanaWord;
}

export interface KanaRow {
  label: string;
  items: (string | null)[];
}

export interface KanaGroup {
  id: string;
  title: string;
  description: string;
  rows: KanaRow[];
}

export interface KanaGuide {
  title: string;
  body: string;
  examples: { japanese: string; reading: string; chinese: string }[];
}

export interface KanaContrast {
  title: string;
  note: string;
  items: { id: string; japanese: string; reading: string; chinese: string }[];
}

export interface KanaConfusion {
  id: string;
  title: string;
  script: "hiragana" | "katakana" | string;
  kind?: "word" | string;
  hint: string;
  chars: string[];
}

export interface KanaData {
  confusions: KanaConfusion[];
  contrasts: KanaContrast[];
  guides: KanaGuide[];
  groups: KanaGroup[];
  items: KanaItem[];
}

export interface AudioSource {
  type?: string;
  label?: string;
  url?: string;
  duration?: number;
  path?: string;
  [key: string]: unknown;
}

export type KanaAudioMap = Record<string, AudioSource & { japanese?: string; reading?: string }>;
export type KanjiAudioMap = Record<string, AudioSource>;

export interface KanjiLesson {
  id: string;
  title: string;
}

export interface KanjiBook {
  id: string;
  title: string;
  lessons: KanjiLesson[];
}

export interface KanjiCourse {
  bookId: string;
  lessonId: string;
  sentenceId?: string;
}

export interface KanjiExample {
  bookId: string;
  lessonId: string;
  lessonTitle: string;
  sentenceId: string;
  japanese: string;
  chinese?: string;
  pdfPages?: number[];
  pdfPageScope?: string;
}

export interface KanjiCharacter {
  character: string;
  frequency: number;
  kind: "kanji" | "chinese-quote" | "iteration" | string;
  on?: string[];
  kun?: string[];
  nanori?: string[];
  meaningsEn?: string[];
  note?: string;
  bookIds?: string[];
  courses?: KanjiCourse[];
  primaryWordId?: string;
  wordIds?: string[];
  examples?: KanjiExample[];
}

export interface KanjiWord {
  id: string;
  expression: string;
  reading: string;
  acceptedReadings?: string[];
  chinese?: string;
  note?: string;
  origin?: "course" | "dictionary" | string;
  kanji?: string[];
  audioId?: string;
  practiceEligible?: boolean;
  courses?: KanjiCourse[];
  sourceUrl?: string;
  meaningsEn?: string[];
}

export interface KanjiData {
  meta?: { kanjiCount?: number; symbolCount?: number; courseCount?: number };
  books: KanjiBook[];
  characters: KanjiCharacter[];
  words: KanjiWord[];
}

export interface ReadingClip extends AudioSource {
  id: string;
  audioId: string;
  reading: string;
  audioReading?: string;
  mode?: "plain" | "linking" | string;
  note?: string;
  path: string;
  type?: string;
  label?: string;
  duration?: number;
}

export type KanjiReadingMap = Record<string, ReadingClip>;

/** 字音参照（音读／训读／名乘）：与普通词条共用播放接口。 */
export interface KanjiReadingWord {
  id: string;
  audioId: string;
  reading: string;
  audioReading: string;
  audioMode: string;
  audioNote: string;
  expression: string;
  rawReading: string;
  kind: string;
  character: string;
  referenceType: "character-reading";
  audioPath: string;
  audioSource: ReadingClip;
}

export type KanjiPlayableWord = KanjiWord | KanjiReadingWord;

export interface ExpressionReference {
  bookId: string;
  lessonId: string;
  lessonLabel: string;
  sentenceId: string;
  text: string;
  anchor?: string;
}

export interface ExpressionExample {
  japanese: string;
  reading: string;
  chinese: string;
}

export interface ExpressionEntry {
  id: string;
  expression: string;
  reading: string;
  meaning: string;
  wordClass: string;
  usage: string;
  contrast: string;
  politeness: string;
  example: ExpressionExample;
  references?: ExpressionReference[];
  coverage?: unknown;
}

export interface ExpressionProductionModel {
  japanese: string;
  reading: string;
  chinese: string;
}

export interface ExpressionProduction {
  prompt: string;
  checks: string[];
  model: ExpressionProductionModel;
}

export interface ExpressionCategory {
  id: string;
  title: string;
  description: string;
  guide: { title: string; text: string }[];
  production: ExpressionProduction;
  entries: ExpressionEntry[];
}

export interface ExpressionsBook {
  id: string;
  title: string;
  sourceSHA256?: string;
}

export interface ExpressionsData {
  categories: ExpressionCategory[];
  books: ExpressionsBook[];
  counts?: unknown;
  authorSources?: unknown;
}

export interface ExpressionEntryView extends ExpressionEntry {
  categoryId: string;
  categoryTitle: string;
}

export interface ExpressionAudioItem {
  audioId?: string;
  path: string;
  type?: string;
  label?: string;
  duration?: number;
  locale?: string;
  [key: string]: unknown;
}

export interface ExpressionsAudioData {
  entries: Record<string, { word?: ExpressionAudioItem; example?: ExpressionAudioItem }>;
  models: Record<string, ExpressionAudioItem>;
}
