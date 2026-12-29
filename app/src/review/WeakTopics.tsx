// 复习中心 · 易错知识点：只从真实错题出发，用英语词库主题与原句语法标签归组；
// 折叠后才按最近错误最多加载 20 课（去重、限并发），标签不代表语法判错。
import { ArrowRight, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { Atlas, BookId } from "../atlas/types";
import { loadCourseLesson } from "../course/data";
import {
  allBookmarks,
  bookmarkKey,
  bookIdFromKey,
  readerState,
  type AnyBookmark,
} from "../course/readerState";
import type { ReviewItem } from "./types";
import "../styles/weak-topics.css";

const MAX_LESSONS = 20;
const MAX_GROUPS = 5;
const MAX_CONCURRENCY = 4;
type GroupSource = "topic" | "grammar";

const LANG_LABEL: Record<ReviewItem["lang"], string> = { en: "英语", ja: "日语" };
const SOURCE_LABEL: Record<GroupSource, string> = { topic: "词汇主题", grammar: "语法标签" };

interface LessonLocation {
  book: BookId;
  lessonId: string;
  sid: string;
}

interface LessonRef {
  key: string;
  book: BookId;
  lessonId: string;
}

interface WordSeed {
  key: string;
  lang: "en";
  label: string;
  item: ReviewItem;
}

interface GrammarEntry {
  item: ReviewItem;
  lessonKey: string;
  sid: string;
  recent: number | null;
  errors: number;
}

interface LoadedLessons {
  sig: string;
  /** `${lessonKey}\u0000${sid}` → 原句真实 grammarTags；空数组表示句子存在但没有标签。 */
  tags: Map<string, string[]>;
  failed: number;
}

interface WeakGroup {
  key: string;
  lang: ReviewItem["lang"];
  source: GroupSource;
  label: string;
  items: ReviewItem[];
  recent: number | null;
}

function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function errorCount(item: ReviewItem): number {
  return typeof item.errors === "number" && Number.isFinite(item.errors) ? Math.max(0, item.errors) : 0;
}

function errorTime(value: number | null): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function compareTimeDesc(a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

function wordTopic(item: ReviewItem, atlas: Atlas): { slug: string; label: string } | null {
  if (item.kind !== "word" || item.lang !== "en") return null;
  const id = clean(item.id);
  if (!id) return null;
  const ref = atlas.byId.get(id) ?? atlas.byWord.get(id.toLowerCase());
  if (!ref) return null;
  const pair = Number.isInteger(ref.topic) ? atlas.topics[ref.topic] : undefined;
  const slug = clean(pair?.[0]);
  const label = clean(pair?.[1]);
  return slug && label ? { slug, label } : null;
}

function sentenceLocation(item: ReviewItem, bookmarks: Map<string, AnyBookmark>): LessonLocation | null {
  const bookmark = bookmarks.get(`${item.lang}\u0000${item.id}`);
  if (!bookmark) return null;
  const lessonId = clean(bookmark.lessonId);
  const sid = clean(bookmark.sentenceId);
  if (!lessonId || !sid) return null;
  const book =
    bookmark.lang === "ja"
      ? bookIdFromKey("ja", bookmark.bookId)
      : bookIdFromKey("en", bookmark.book);
  if (book === undefined || !Number.isInteger(book) || book < 1 || book > 10) return null;
  const expectedLang: ReviewItem["lang"] = book >= 5 ? "ja" : "en";
  if (expectedLang !== item.lang) return null;
  return { book, lessonId, sid };
}

/** 听写 id 约定为 `${unitId}|${sid}`；优先用 ReviewItem 上已解析的 unitId / sid。 */
function parseDictation(item: ReviewItem): { unitId: string; sid: string } | null {
  const raw = clean(item.id);
  const at = raw.search(/[|:]/);
  const unitId = clean(item.unitId) || (at > 0 ? clean(raw.slice(0, at)) : "");
  const sid = clean(item.sid) || (at > 0 ? clean(raw.slice(at + 1)) : "");
  return unitId && sid ? { unitId, sid } : null;
}

function dictationLocation(item: ReviewItem, atlas: Atlas): LessonLocation | null {
  const parsed = parseDictation(item);
  if (!parsed) return null;
  const unit = atlas.unitsById.get(parsed.unitId);
  if (!unit) return null;
  const lessonId = clean(unit.lessonId);
  const book = unit.book;
  if (!lessonId || !Number.isInteger(book) || book < 1 || book > 10) return null;
  const expectedLang: ReviewItem["lang"] = unit.lang ?? (book >= 5 ? "ja" : "en");
  if (expectedLang !== item.lang) return null;
  return { book, lessonId, sid: parsed.sid };
}

function tagsOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const tag = value.trim();
    if (tag) out.add(tag);
  }
  return [...out];
}

export function WeakTopics({
  items,
  onStart,
}: {
  items: ReviewItem[];
  onStart: (items: ReviewItem[]) => void;
}) {
  const atlas = useAtlas();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<LoadedLessons | null>(null);

  const model = useMemo(() => {
    const bookmarks = new Map<string, AnyBookmark>();
    for (const bookmark of allBookmarks(readerState())) {
      bookmarks.set(`${bookmark.lang}\u0000${bookmarkKey(bookmark)}`, bookmark);
    }
    const wordSeeds: WordSeed[] = [];
    const entries: GrammarEntry[] = [];
    const lessons = new Map<string, LessonRef>();
    const seen = new Set<string>();

    for (const item of items) {
      if (!item || typeof item.key !== "string" || !item.key || seen.has(item.key)) continue;
      if (item.lang !== "en" && item.lang !== "ja") continue;
      if (errorCount(item) === 0 && errorTime(item.lastError) === null) continue;
      seen.add(item.key);

      if (item.kind === "word") {
        const topic = wordTopic(item, atlas);
        if (topic) {
          wordSeeds.push({
            key: `en:topic:${topic.slug}`,
            lang: "en",
            label: topic.label,
            item,
          });
        }
        continue;
      }

      const location =
        item.kind === "sentence"
          ? sentenceLocation(item, bookmarks)
          : item.kind === "dictation"
            ? dictationLocation(item, atlas)
            : null;
      if (!location) continue;

      const lessonKey = `${location.book}|${location.lessonId}`;
      if (!lessons.has(lessonKey)) {
        lessons.set(lessonKey, { key: lessonKey, book: location.book, lessonId: location.lessonId });
      }
      entries.push({
        item,
        lessonKey,
        sid: location.sid,
        recent: errorTime(item.lastError),
        errors: errorCount(item),
      });
    }

    // 按最近错误排序后取前 20 个不同册课；同一课的多条错题只加载一次。
    entries.sort(
      (a, b) =>
        compareTimeDesc(a.recent, b.recent) ||
        b.errors - a.errors ||
        a.item.key.localeCompare(b.item.key),
    );
    const selectedKeys = new Set<string>();
    for (const entry of entries) {
      if (selectedKeys.size >= MAX_LESSONS) break;
      selectedKeys.add(entry.lessonKey);
    }
    const selectedLessons: LessonRef[] = [];
    for (const key of selectedKeys) {
      const lesson = lessons.get(key);
      if (lesson) selectedLessons.push(lesson);
    }
    const selectedEntries = entries.filter((entry) => selectedKeys.has(entry.lessonKey));
    const sig = [...selectedKeys].sort().join("\u0001");

    return {
      wordSeeds,
      selectedEntries,
      selectedLessons,
      sig,
      skippedLessons: Math.max(0, lessons.size - selectedKeys.size),
      hasCandidates: wordSeeds.length > 0 || entries.length > 0,
    };
  }, [items, atlas]);

  const signature = model.sig;
  const result = loaded?.sig === signature ? loaded : null;
  const loading = open && model.selectedLessons.length > 0 && !result;

  useEffect(() => {
    if (!open || !model.selectedLessons.length || loaded?.sig === signature) return;
    let live = true;
    let cursor = 0;
    let failed = 0;
    const tags = new Map<string, string[]>();

    const worker = async () => {
      while (live) {
        const index = cursor++;
        const lesson = model.selectedLessons[index];
        if (!lesson) return;
        try {
          const data = await loadCourseLesson(lesson.book, lesson.lessonId);
          if (!live) return;
          for (const paragraph of data.lesson?.paragraphs ?? []) {
            for (const sentence of paragraph.sentences ?? []) {
              const sid = clean(sentence.id);
              if (!sid) continue;
              tags.set(`${lesson.key}\u0000${sid}`, tagsOf(sentence.grammarTags));
            }
          }
        } catch {
          if (live) failed += 1;
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(MAX_CONCURRENCY, model.selectedLessons.length) },
      () => worker(),
    );
    void Promise.all(workers).then(() => {
      if (live) setLoaded({ sig: signature, tags, failed });
    });
    return () => {
      live = false;
    };
  }, [open, signature, loaded]);

  const groups = useMemo<WeakGroup[]>(() => {
    const buckets = new Map<
      string,
      {
        key: string;
        lang: ReviewItem["lang"];
        source: GroupSource;
        label: string;
        items: Map<string, ReviewItem>;
        recent: number | null;
      }
    >();

    const add = (key: string, lang: ReviewItem["lang"], source: GroupSource, label: string, item: ReviewItem) => {
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { key, lang, source, label, items: new Map(), recent: null };
        buckets.set(key, bucket);
      }
      if (bucket.items.has(item.key)) return;
      bucket.items.set(item.key, item);
      const recent = errorTime(item.lastError);
      if (recent !== null && (bucket.recent === null || recent > bucket.recent)) bucket.recent = recent;
    };

    for (const seed of model.wordSeeds) {
      add(seed.key, seed.lang, "topic", seed.label, seed.item);
    }

    if (result) {
      for (const entry of model.selectedEntries) {
        const sentenceTags = result.tags.get(`${entry.lessonKey}\u0000${entry.sid}`);
        if (!sentenceTags?.length) continue;
        for (const label of sentenceTags) {
          add(`${entry.item.lang}:grammar:${label}`, entry.item.lang, "grammar", label, entry.item);
        }
      }
    }

    const list: WeakGroup[] = [];
    for (const bucket of buckets.values()) {
      list.push({
        key: bucket.key,
        lang: bucket.lang,
        source: bucket.source,
        label: bucket.label,
        items: [...bucket.items.values()].sort(
          (a, b) =>
            Number(a.mastered) - Number(b.mastered) ||
            errorCount(b) - errorCount(a) ||
            compareTimeDesc(errorTime(a.lastError), errorTime(b.lastError)) ||
            a.key.localeCompare(b.key),
        ),
        recent: bucket.recent,
      });
    }
    list.sort(
      (a, b) =>
        b.items.length - a.items.length ||
        compareTimeDesc(a.recent, b.recent) ||
        (a.lang === b.lang ? 0 : a.lang === "en" ? -1 : 1) ||
        a.label.localeCompare(b.label, "zh-Hans-CN"),
    );
    return list;
  }, [model.wordSeeds, model.selectedEntries, result]);

  if (!model.hasCandidates) return null;
  if (result && !groups.length) return null;

  const visibleGroups = groups.slice(0, MAX_GROUPS);
  const failed = result?.failed ?? 0;

  return (
    <details className="weak-topics" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="wt-head">
        <ChevronRight size={16} className="wt-arrow" aria-hidden="true" />
        <span className="wt-title">易错知识点</span>
        <span className="wt-hint">错题关联 · 按需加载最多 {MAX_LESSONS} 课</span>
      </summary>
      {open && (
        <div className="wt-body">
          {loading && (
            <p className="wt-status" role="status">
              正在按最近错误加载最多 {MAX_LESSONS} 课的语法标签…
            </p>
          )}

          {visibleGroups.length > 0 && (
            <ol className="wt-groups" aria-label="易错知识点题组">
              {visibleGroups.map((group) => (
                <li key={group.key} className="wt-group">
                  <div className="wt-main">
                    <div className="wt-group-head">
                      <span className={`wt-lang is-${group.lang}`}>{LANG_LABEL[group.lang]}</span>
                      <span className="wt-source">{SOURCE_LABEL[group.source]}</span>
                    </div>
                    <strong className="wt-label">{group.label}</strong>
                    <span className="wt-count">覆盖 {group.items.length} 条错题</span>
                  </div>
                  <button
                    type="button"
                    className="wt-start"
                    onClick={() => onStart(group.items)}
                    aria-label={`练这组：${LANG_LABEL[group.lang]}${SOURCE_LABEL[group.source]}「${group.label}」，${group.items.length} 条错题`}
                  >
                    练这组 <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          )}

          {!loading && visibleGroups.length > 0 && (
            <p className="wt-note">
              范围：只看有真实错误记录的条目；英语词汇按真实主题归组，难句与听写按最近错误最多取 {MAX_LESSONS}{" "}
              课去重后读取原句语法标签，未匹配、已删除或加载失败的不计入
              {model.skippedLessons > 0 ? `（另有 ${model.skippedLessons} 课超出范围未加载）` : ""}
              {failed > 0 ? `（${failed} 课加载失败）` : ""}。按错题覆盖条目排序，最多展示 {MAX_GROUPS} 组
              {groups.length > MAX_GROUPS ? `（当前为前 ${MAX_GROUPS} 组）` : ""}。标签仅表示错题关联的知识点，不代表语法判错。
            </p>
          )}
        </div>
      )}
    </details>
  );
}
