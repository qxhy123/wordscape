// 难句收藏本 · 待巩固句的语法标签汇总：只跟随语种筛选，只纳入已复习且 step===0 的最近收藏；
// 展开后才按册课去重加载课文，按句 ID 取真实 grammarTags，标签不代表答错原因。
import { ArrowRight, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { BookId } from "../atlas/types";
import { loadCourseLesson, type CourseLesson } from "../course/data";
import { bookmarkKey, type AnyBookmark } from "../course/readerState";
import { href } from "../lib/router";
import { bookmarkBook, bookmarkText, bookFull, bookShort, type Lang } from "./shared";
import "../styles/bookmark-focus.css";

const MAX_FOCUS = 12;
const LANG_LABEL: Record<Lang, string> = { en: "英语", ja: "日语" };
const keyOf = (b: AnyBookmark) => `${b.lang}|${bookmarkKey(b)}`;

interface Loaded {
  sig: string;
  /** 句子键 → 真实语法标签；null 表示册课或句子缺失。 */
  tags: Map<string, string[] | null>;
  failed: number;
}

export function BookmarkFocus({ items, lang }: { items: AnyBookmark[]; lang: Lang | "all" }) {
  const [open, setOpen] = useState(false);
  const focus = useMemo(
    () =>
      items
        .filter((b) => (lang === "all" || b.lang === lang) && (Number(b.reps) || 0) > 0 && (Number(b.step) || 0) === 0)
        .sort((a, b) => (Number(b.lastReview) || Number(b.at) || 0) - (Number(a.lastReview) || Number(a.at) || 0))
        .slice(0, MAX_FOCUS),
    [items, lang],
  );
  const signature = focus.map((b) => `${keyOf(b)}|${b.lessonId}`).join(",");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const result = loaded?.sig === signature ? loaded : null;

  useEffect(() => {
    if (!open || !focus.length || loaded?.sig === signature) return;
    let live = true;
    const lessons = new Map<string, { book: BookId; lessonId: string }>();
    for (const b of focus) {
      const book = bookmarkBook(b);
      lessons.set(`${book}|${b.lessonId}`, { book, lessonId: b.lessonId });
    }
    Promise.all(
      [...lessons].map(async ([k, v]): Promise<[string, CourseLesson | null]> => {
        try {
          return [k, await loadCourseLesson(v.book, v.lessonId)];
        } catch {
          return [k, null];
        }
      }),
    ).then((entries) => {
      if (!live) return;
      const byLesson = new Map(entries);
      const tags = new Map<string, string[] | null>();
      let failed = 0;
      for (const [, l] of entries) if (!l) failed++;
      for (const b of focus) {
        const lesson = byLesson.get(`${bookmarkBook(b)}|${b.lessonId}`);
        const sentence = lesson?.lesson.paragraphs.flatMap((p) => p.sentences).find((s) => s.id === b.sentenceId);
        tags.set(keyOf(b), sentence ? sentence.grammarTags ?? [] : null);
      }
      setLoaded({ sig: signature, tags, failed });
    });
    return () => {
      live = false;
    };
  }, [open, focus, signature, loaded]);

  const groups = useMemo(() => {
    if (!result) return [];
    const byLang = new Map<Lang, Map<string, { keys: Set<string>; items: AnyBookmark[] }>>();
    for (const b of focus) {
      const tags = result.tags.get(keyOf(b));
      if (!tags?.length) continue;
      let map = byLang.get(b.lang);
      if (!map) byLang.set(b.lang, (map = new Map()));
      for (const tag of tags) {
        let entry = map.get(tag);
        if (!entry) map.set(tag, (entry = { keys: new Set(), items: [] }));
        const key = keyOf(b);
        if (entry.keys.has(key)) continue;
        entry.keys.add(key);
        entry.items.push(b);
      }
    }
    return (["en", "ja"] as const)
      .map((lg) => {
        const sample = new Set(focus.filter((b) => b.lang === lg).map(keyOf)).size;
        const map = byLang.get(lg);
        const top = map
          ? [...map]
              .map(([tag, entry]) => ({ tag, count: entry.keys.size, items: entry.items }))
              .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "zh-Hans-CN"))
              .slice(0, 3)
          : [];
        return { lang: lg, sample, top };
      })
      .filter((g) => g.sample > 0);
  }, [focus, result]);

  const missing = result
    ? new Set(focus.filter((b) => !result.tags.get(keyOf(b))?.length).map(keyOf)).size
    : 0;

  if (!focus.length) return null;

  return (
    <details className="gr-card bmf" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="bmf-head">
        <ChevronRight size={16} className="bmf-arrow" aria-hidden />
        <span className="bmf-title">难句语法分析</span>
        <span className="muted bmf-hint">{focus.length} 句待巩固 · 按课文标签汇总</span>
      </summary>
      {open && (
        <div className="bmf-body">
          {!result ? (
            <p className="muted bmf-note">正在按册课加载相关课文的语法标签…</p>
          ) : (
            <>
              {groups.map((g) => (
                <section key={g.lang} className="bmf-group" aria-label={`${LANG_LABEL[g.lang]}语法标签统计`}>
                  <h3 className="bmf-group-head">
                    {LANG_LABEL[g.lang]} <small className="muted">样本 {g.sample} 句</small>
                  </h3>
                  {g.top.length ? (
                    <ol className="bmf-list">
                      {g.top.map((t, i) => (
                        <li key={t.tag} className="bmf-item">
                          <div className="bmf-item-head">
                            <span className="bmf-rank" aria-hidden>
                              {i + 1}
                            </span>
                            <span className="bmf-tag">{t.tag}</span>
                            <span className="muted bmf-count">{t.count} 句</span>
                          </div>
                          <div className="bmf-links">
                            {t.items.map((b) => {
                              const book = bookmarkBook(b);
                              return (
                                <a
                                  key={keyOf(b)}
                                  className="chip-btn bmf-link"
                                  href={href({ page: "read", book, lesson: b.lessonId, s: b.sentenceId })}
                                  title={`${bookFull(book)} ${b.lessonId}：${bookmarkText(b)}`}
                                >
                                  {bookShort(book)} · {b.sentenceId} <ArrowRight size={12} aria-hidden />
                                </a>
                              );
                            })}
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="muted bmf-note">该语种样本未匹配到可用语法标签。</p>
                  )}
                </section>
              ))}
              {!groups.length && <p className="muted bmf-note">样本句未匹配到可用语法标签。</p>}
              <p className="bmf-note">
                样本：已复习但仍需再巩固（复习阶段 0）的难句，按最近复习倒序最多取 {MAX_FOCUS} 句，本页 {focus.length} 句。
                {missing
                  ? ` 其中 ${missing} 句缺少课文标签${result.failed ? `（${result.failed} 个册课加载失败）` : ""}，统计可能不完整。`
                  : " 样本均已匹配到课文语法标签。"}
                标签仅表示原句涉及的语法点，不代表复习答错的原因。
              </p>
            </>
          )}
        </div>
      )}
    </details>
  );
}
