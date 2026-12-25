import { DATA_BASE } from "../config";

export interface ReadingItem {
  id: string;
  title: string;
  titleZh: string;
  topic: string;
  cefr: number;
  ids: string[];
  index: number;
}

export interface ReadingQuestion {
  s: string;
  a: "T" | "F" | "NG";
  why: string;
}

export interface ReadingArticle {
  id: string;
  ids: string[];
  title: string;
  titleZh: string;
  topic: string;
  cefr: number;
  paras: string[];
  zh: string[];
  q: ReadingQuestion[];
}

interface ReadingIndexPayload {
  v: number;
  count: number;
  items: ReadingItem[];
}

const CHUNK_SIZE = 100;
const READING_CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];

export function readingCefrName(value: number): string {
  return READING_CEFR[value] ?? "—";
}

let indexPromise: Promise<ReadingItem[]> | null = null;
const chunkCache = new Map<number, Promise<Record<string, ReadingArticle>>>();

export function loadReadingIndex(): Promise<ReadingItem[]> {
  if (!indexPromise) {
    indexPromise = fetch(`${DATA_BASE}/readings/index.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`书房索引加载失败（${r.status}）`);
        return r.json() as Promise<ReadingIndexPayload>;
      })
      .then((data) =>
        (data.items || []).map((item, i) => ({ ...item, index: i })),
      )
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

function loadChunk(number: number): Promise<Record<string, ReadingArticle>> {
  let p = chunkCache.get(number);
  if (!p) {
    p = fetch(`${DATA_BASE}/readings/chunk-${String(number).padStart(2, "0")}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`短文分卷载入失败（${r.status}）`);
        return r.json() as Promise<Record<string, ReadingArticle>>;
      })
      .catch((err) => {
        chunkCache.delete(number);
        throw err;
      });
    chunkCache.set(number, p);
  }
  return p;
}

export async function loadReadingArticle(item: ReadingItem): Promise<ReadingArticle> {
  const chunk = await loadChunk(Math.floor(item.index / CHUNK_SIZE));
  const article = chunk[item.id];
  if (!article) throw new Error("这篇短文的数据不完整");
  return article;
}

/** Strip `[[id|surface]]` gloss markup down to readable plain text. */
export function plainReadingText(text: string): string {
  return text.replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, "$1");
}

export function readingMinutes(article: ReadingArticle): number {
  const plain = (article.paras || []).map(plainReadingText).join(" ");
  const words = (plain.match(/[A-Za-z][A-Za-z'’-]*/g) || []).length;
  return Math.max(1, Math.ceil(words / 150));
}

const TOKEN = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;

export type ReadingPart =
  | { kind: "text"; text: string }
  | { kind: "word"; id: string; surface: string };

export function readingParts(text: string): ReadingPart[] {
  const parts: ReadingPart[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((match = TOKEN.exec(text))) {
    if (match.index > last) parts.push({ kind: "text", text: text.slice(last, match.index) });
    parts.push({ kind: "word", id: match[1], surface: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}
