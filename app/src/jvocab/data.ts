// 数据入口：词表按级别懒加载，音频/插画/汉字索引与私有例句/短读按需加载。
import type { BookId } from "../atlas/types";
import { contentUrl, DATA_BASE, getLessonDataBase } from "../config";
import { loadPrivate } from "../course/data";
import { href } from "../lib/router";
import type {
  AudioIndex,
  ExampleIndex,
  ImageIndex,
  KanjiIndex,
  LessonVocab,
  Level,
  ReadingData,
  VocabMeta,
  VocabWord,
} from "./types";

export const LEVELS: Level[] = ["N5", "N4", "N3", "N2", "N1"];
export const LEVEL_NAMES: Record<Level, string> = { N5: "入门", N4: "基础", N3: "进阶", N2: "中上", N1: "高阶" };
export const BOOK_NAMES = ["标日初级上", "标日初级下", "标日中级"];
export const BOOK_LABELS: Record<string, string> = {
  "beginner-1": "初级上",
  "beginner-2": "初级下",
  "intermediate-1": "中级上",
  "intermediate-2": "中级下",
  "advanced-1": "高级上",
  "advanced-2": "高级下",
};
export const JP_BOOK_IDS: Record<string, BookId> = {
  "beginner-1": 5,
  "beginner-2": 6,
  "intermediate-1": 7,
  "intermediate-2": 8,
  "advanced-1": 9,
  "advanced-2": 10,
};
export const THEMES = ["system", "light", "dark", "aurora", "starlight"];
export const RETENTIONS = [85, 90, 95];
export const VOICES = ["audio", "browser"] as const;
export const ART_STYLES = ["new", "classic"] as const;

const memo = new Map<string, Promise<unknown>>();
function getJson<T>(url: string): Promise<T> {
  let p = memo.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`数据读取失败（HTTP ${r.status}）：${url.split("/").slice(-2).join("/")}`);
      return r.json() as Promise<T>;
    });
    p.catch(() => memo.delete(url));
    memo.set(url, p);
  }
  return p as Promise<T>;
}

export const loadMeta = () => getJson<VocabMeta>(`${DATA_BASE}/jvocab/meta.json`);
export const loadLevel = (level: Level) => getJson<VocabWord[]>(`${DATA_BASE}/jvocab/${level.toLowerCase()}.json`);
export const loadImages = () => getJson<ImageIndex>(`${DATA_BASE}/jvocab/images.json`);
export const loadKanji = () => getJson<KanjiIndex>(`${DATA_BASE}/jvocab/kanji.json`);
export const loadAudio = () => getJson<AudioIndex>(`${DATA_BASE}/jvocab/audio.json`);
export const loadExamples = () => loadPrivate<ExampleIndex>("jvocab/examples");
export const loadReading = () => loadPrivate<ReadingData>("jvocab/reading");

/** 课文词表键：<book>-<lesson>，如 beginner-1-L01（原链接 #atlas?lesson=<key>）。 */
export const LESSON_KEY = /^(beginner|intermediate|advanced)-[12]-[LR]\d+$/;
export const BOOK_FULL_NAMES: Record<string, string> = {
  "beginner-1": "标日初级上",
  "beginner-2": "标日初级下",
  "intermediate-1": "标日中级上",
  "intermediate-2": "标日中级下",
  "advanced-1": "标日高级上",
  "advanced-2": "标日高级下",
};
/** 每课词表属于私有课程数据（lessons/ 目录不进公开仓库），与课文一样从资源源读取。 */
export function loadLessonVocab(key: string): Promise<LessonVocab> {
  if (!LESSON_KEY.test(key)) return Promise.reject(new Error("未能载入指定标日课文词表。"));
  return getJson<LessonVocab>(`${getLessonDataBase()}/jvocab/lessons/${key}.json`);
}

export function loadAllLevels(): Promise<VocabWord[]> {
  return Promise.all(LEVELS.map((level) => loadLevel(level))).then((lists) => lists.flat());
}

export function levelOfId(id: string): Level | null {
  const prefix = (id || "").slice(0, 2).toUpperCase();
  return (LEVELS as string[]).includes(prefix) ? (prefix as Level) : null;
}

/**
 * 词条插画：key 形如共享插画名、jp:xxx（日语专属）或 topic:xxx（主题兜底）。
 * 日语专属插画随前端发布（app/public/jvocab/media），共享插画库 vocab/media 走资源源。
 */
export function imageUrl(key: string | undefined, size: "thumb" | "img"): string {
  if (!key) return "";
  if (key.startsWith("jp:")) return `${import.meta.env.BASE_URL}jvocab/media/${size}/${encodeURIComponent(key.slice(3))}.webp`;
  if (key.startsWith("topic:")) return contentUrl(`vocab/media/brand/topic-${encodeURIComponent(key.slice(6))}.webp`);
  return contentUrl(`vocab/media/${size}/${encodeURIComponent(key)}.webp`);
}

export function isTopicArt(key: string | undefined): boolean {
  return Boolean(key && key.startsWith("topic:"));
}

export const audioUrl = (path: string | undefined) => (path ? contentUrl(path) : "");
export const exampleAudioUrl = (audioId: string | undefined) =>
  audioId ? contentUrl(`japanese/sentence-audio/audio/${encodeURIComponent(audioId)}.mp3`) : "";

/** 例句出处：课文原句 → 精读句子，用词例句 → 精读用词讲解，表达库 → 表达工具。 */
export function exampleLink(example: { k: number; b?: string; l?: string; s?: string }): string {
  if (example.k === 2) return href({ page: "tool", tool: "expressions", rest: [], params: {} });
  const book = example.b ? JP_BOOK_IDS[example.b] : undefined;
  if (!book || !example.l) return "";
  return href({
    page: "read",
    book,
    lesson: example.l,
    s: example.s || undefined,
    view: example.k === 1 ? "wording" : undefined,
  });
}

export function wordHref(id: string): string {
  return href({ page: "tool", tool: "jvocab", rest: ["w", id], params: {} });
}

export function jvHref(rest: string[] = [], params: Record<string, string> = {}): string {
  return href({ page: "tool", tool: "jvocab", rest, params });
}

export function kanjiHref(char: string): string {
  return href({ page: "tool", tool: "kanji", rest: ["char", char], params: {} });
}
