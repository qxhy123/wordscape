// 课内听力断点（localStorage 'wordscape:listening-position-v1'）：每册每课一条，保留最近 100 课，日语补充课（R01…）单独存放。
const KEY = "wordscape:listening-position-v1";
const MAX_LESSONS = 100;

export type ListeningMode = "sentence" | "lesson";
export interface ListeningPosition {
  id: string;
  offset: number;
  mode: ListeningMode;
}
interface Entry extends ListeningPosition {
  lessonId: string;
}
interface BookPositions {
  lessons: Entry[];
  supplements: Entry[];
}
type Table = Record<string, BookPositions>;

const cleanPosition = (value: unknown): ListeningPosition | null => {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !v.id) return null;
  if (typeof v.offset !== "number" || !Number.isFinite(v.offset)) return null;
  if (v.mode !== "sentence" && v.mode !== "lesson") return null;
  return { id: v.id, offset: Math.max(0, v.offset), mode: v.mode };
};

const cleanEntries = (raw: unknown): Entry[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const lessonId = (item as Record<string, unknown>).lessonId;
    if (typeof lessonId !== "string" || !lessonId || seen.has(lessonId)) continue;
    const pos = cleanPosition(item);
    if (!pos) continue;
    seen.add(lessonId);
    out.push({ ...pos, lessonId });
    if (out.length >= MAX_LESSONS) break;
  }
  return out;
};

const normalize = (raw: unknown): Table => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Table = {};
  for (const [book, rec] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(book) || !rec || typeof rec !== "object" || Array.isArray(rec)) continue;
    const r = rec as Record<string, unknown>;
    const lessons = cleanEntries(r.lessons);
    const supplements = cleanEntries(r.supplements);
    if (lessons.length || supplements.length) out[book] = { lessons, supplements };
  }
  return out;
};

let cache: Table | null = null;

function load(): Table {
  if (!cache) {
    try {
      cache = normalize(JSON.parse(localStorage.getItem(KEY) || "{}"));
    } catch {
      cache = {};
    }
  }
  return cache;
}

function persist(table: Table) {
  cache = table;
  try {
    localStorage.setItem(KEY, JSON.stringify(table));
  } catch {
    // 存储不可用时只保留本次会话
  }
}

export function readPosition(bookId: number, lessonId: string): ListeningPosition | null {
  const rec = load()[String(bookId)];
  const bucket = /^R\d+/i.test(lessonId) ? rec?.supplements : rec?.lessons;
  const hit = bucket?.find((e) => e.lessonId === lessonId);
  return hit ? { id: hit.id, offset: hit.offset, mode: hit.mode } : null;
}

export function savePosition(bookId: number, lessonId: string, value: ListeningPosition | null): void {
  const clean = value === null ? null : cleanPosition(value);
  if (value !== null && !clean) return;
  const key = String(bookId);
  const table = load();
  const rec = table[key] ?? { lessons: [], supplements: [] };
  const bucketKey = /^R\d+/i.test(lessonId) ? "supplements" : "lessons";
  const bucket = rec[bucketKey];
  const rest = bucket.filter((e) => e.lessonId !== lessonId);
  if (clean === null && rest.length === bucket.length) return;
  const nextBucket = clean === null ? rest : [{ ...clean, lessonId }, ...rest].slice(0, MAX_LESSONS);
  const nextRec: BookPositions = { ...rec, [bucketKey]: nextBucket };
  const next: Table = { ...table };
  if (nextRec.lessons.length || nextRec.supplements.length) next[key] = nextRec;
  else delete next[key];
  persist(next);
}
