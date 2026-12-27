import { APP_EN, APP_NAME, ATLAS_MEDIA_BASE, contentUrl, DATA_BASE, DATA_VER, getLessonDataBase } from "../config";
import type {
  Atlas,
  BookId,
  BookMeta,
  Entry,
  LessonLine,
  LessonUnit,
  UnitSummary,
  WordRef,
} from "./types";
import { MEDIA } from "./types";
import { scheduleLegacyVocabMigration } from "./legacyVocab";
import "../store/appearance";

interface BooksPayload {
  generatedAt: string;
  topics: [string, string][];
  cefr: string[];
  books: BookMeta[];
  units: UnitSummary[];
}

interface LessonFileEntry {
  lines: LessonLine[];
  notes: string;
}

type LessonFile = Record<string, LessonFileEntry>;

function getMediaFlags(ref: WordRef | Entry): number {
  return "media" in ref && typeof ref.media === "number" ? ref.media : (ref as Entry).m;
}

function indexByWord(words: WordRef[]): Map<string, WordRef> {
  const map = new Map<string, WordRef>();
  for (const w of words) {
    const key = w.word.toLowerCase();
    if (!map.has(key)) map.set(key, w);
  }
  return map;
}

function entryToRef(
  e: Entry,
  order: number,
  cefrIndex: Map<string, number>,
  topicIndex: Map<string, number>,
): WordRef {
  const primary = e.senses[0];
  const zh = primary ? (primary.pos ? `${primary.pos} ${primary.zh}` : primary.zh) : "";
  const rest = e.senses
    .slice(1)
    .map((s) => (s.pos ? `${s.pos} ${s.zh}` : s.zh))
    .filter(Boolean)
    .join("；");

  const ref: WordRef = {
    id: e.id,
    word: e.w,
    zh,
    ipa: e.uk || e.us || "",
    cefr: cefrIndex.get(e.cefr) ?? Math.max(0, (e.books[0] ?? 1) - 1),
    topic: topicIndex.get(e.topic) ?? Math.max(0, topicIndex.size - 1),
    media: e.m,
    order,
    books: e.books,
    units: e.units,
  };
  if (rest) ref.more = rest;
  if (e.atlasId) ref.atlasId = e.atlasId;
  if (e.ownAudio) ref.ownAudio = true;
  return ref;
}

export async function loadAtlas(): Promise<Atlas> {
  const [booksRes, wordsRes] = await Promise.all([
    fetch(`${DATA_BASE}/books.json`),
    fetch(`${DATA_BASE}/words.json`),
  ]);

  if (!booksRes.ok) throw new Error(`课程索引加载失败（${booksRes.status}）`);
  if (!wordsRes.ok) throw new Error(`词库数据加载失败（${wordsRes.status}）`);

  const [booksData, entries] = (await Promise.all([
    booksRes.json(),
    wordsRes.json(),
  ])) as [BooksPayload, Entry[]];

  const cefrIndex = new Map<string, number>(booksData.cefr.map((c, i) => [c, i]));
  const topicIndex = new Map<string, number>(booksData.topics.map(([slug], i) => [slug, i]));

  const entryMap = new Map<string, Entry>();
  const words: WordRef[] = [];
  let examples = 0;
  let illustrated = 0;

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    entryMap.set(e.id, e);
    examples += e.ex.length;
    if (e.m & MEDIA.img) illustrated++;
    words.push(entryToRef(e, i, cefrIndex, topicIndex));
  }

  const byId = new Map<string, WordRef>(words.map((w) => [w.id, w]));
  const byWord = indexByWord(words);
  scheduleLegacyVocabMigration("nce-atlas", new Set(byId.keys()));

  const booksById = new Map<BookId, BookMeta>(booksData.books.map((b) => [b.id, b]));
  const unitsById = new Map<string, UnitSummary>(booksData.units.map((u) => [u.id, u]));
  const unitsByBook = new Map<BookId, UnitSummary[]>();
  for (const b of booksData.books) unitsByBook.set(b.id, []);
  for (const u of booksData.units) {
    const list = unitsByBook.get(u.book);
    if (list) list.push(u);
    else unitsByBook.set(u.book, [u]);
  }

  const lessonCache = new Map<string, LessonUnit>();
  const bookLessonPending = new Map<BookId, Promise<void>>();
  let cachedLessonBase = "";

  const loadBookLessons = (book: BookId): Promise<void> => {
    const base = getLessonDataBase();
    if (cachedLessonBase && cachedLessonBase !== base) {
      lessonCache.clear();
      bookLessonPending.clear();
    }
    cachedLessonBase = base;
    let p = bookLessonPending.get(book);
    if (!p) {
      const q = DATA_VER ? `?v=${DATA_VER}` : "";
      p = fetch(`${base}/lessons/b${book}.json${q}`)
        .then(async (r) => {
          const ct = r.headers.get("content-type") || "";
          if (!r.ok || ct.includes("text/html")) {
            throw new Error(`LESSON_PACK_MISSING:${book}:${r.status}`);
          }
          try {
            return (await r.json()) as LessonFile;
          } catch {
            throw new Error(`LESSON_PACK_MISSING:${book}:invalid-json`);
          }
        })
        .then((data) => {
          const bookUnits = unitsByBook.get(book) ?? [];
          for (const summary of bookUnits) {
            const payload = data[summary.id];
            lessonCache.set(summary.id, {
              ...summary,
              lines: payload?.lines ?? [],
              notes: payload?.notes ?? "",
            });
          }
        })
        .catch((err) => {
          bookLessonPending.delete(book);
          throw err;
        });
      bookLessonPending.set(book, p);
    }
    return p;
  };

  return {
    id: "nce-atlas",
    name: `${APP_NAME} · ${APP_EN}`,
    kind: "open",
    count: words.length,
    examples,
    illustrated,
    topics: booksData.topics,
    cefr: booksData.cefr,
    words,
    byId,
    byWord,
    books: booksData.books,
    booksById,
    units: booksData.units,
    unitsById,
    unitsByBook,
    peek: (id) => entryMap.get(id),
    async entry(id) {
      const hit = entryMap.get(id);
      if (!hit) throw new Error(`没有找到词条 ${id}`);
      return hit;
    },
    peekLesson: (unitId) => lessonCache.get(unitId),
    async lesson(unitId) {
      const base = getLessonDataBase();
      if (cachedLessonBase && cachedLessonBase !== base) {
        lessonCache.clear();
        bookLessonPending.clear();
        cachedLessonBase = "";
      }
      const hit = lessonCache.get(unitId);
      if (hit) return hit;
      const summary = unitsById.get(unitId);
      if (!summary) throw new Error(`没有找到课文 ${unitId}`);
      await loadBookLessons(summary.book);
      const loaded = lessonCache.get(unitId);
      if (!loaded) throw new Error(`没有找到课文 ${unitId}`);
      return loaded;
    },
    img(ref, size = "full") {
      if (!ref.atlasId) return null;
      return getMediaFlags(ref) & MEDIA.img
        ? `${ATLAS_MEDIA_BASE}/${size === "thumb" ? "thumb" : "img"}/${ref.atlasId}.webp`
        : null;
    },
    audio(ref, kind) {
      return ref.ownAudio ? contentUrl(`vocab/media/ex/word-${kind}-${ref.id}.mp3`) : wordAtlasClip(ref, kind);
    },
    exampleAudio(entry, ex) {
      if (!ex.au) return null;
      return ex.au === "ex" || ex.au === "ex2" ? wordAtlasClip(entry, ex.au) : contentUrl(ex.au);
    },
  };
}

function wordAtlasClip(ref: WordRef | Entry, kind: "uk" | "us" | "ex" | "ex2"): string | null {
  if (!ref.atlasId) return null;
  return getMediaFlags(ref) & MEDIA[kind] ? `${ATLAS_MEDIA_BASE}/audio/${kind}/${ref.atlasId}.mp3` : null;
}
