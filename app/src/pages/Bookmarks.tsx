// 难句收藏本：新概念四册 + 标日六册的收藏合并到一页，可按语种 / 册 / 到期筛选，并进入 SRS 主动召回复习。
import { ArrowRight, Bookmark, BrainCircuit, Search, Turtle, Volume2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { BookId } from "../atlas/types";
import {
  allBookmarks,
  bookmarkKey,
  isBookmarkDue,
  updateReaderState,
  useReaderState,
  type AnyBookmark,
  type JpBookmark,
  type NceBookmark,
} from "../course/readerState";
import { BookmarkFocus } from "../grammar/BookmarkFocus";
import { BookmarkReview } from "../grammar/BookmarkReview";
import { bookFull, bookmarkAudioUrl, bookmarkBook, bookmarkText, type Lang } from "../grammar/shared";
import { Mark } from "../grammar/ui";
import { play } from "../lib/audio";
import { href, type Route } from "../lib/router";
import "../styles/grammar.css";

export function BookmarksPage({ route }: { route: Extract<Route, { page: "bookmarks" }> }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.review, route.lang]);
  return <div className="page gr-page">{route.review ? <BookmarkReview lang={route.lang} /> : <BookmarkList />}</div>;
}

interface Removed {
  item: AnyBookmark;
  index: number;
}

/** 从收藏表里移除一句；返回原位置以便撤销。 */
function removeBookmark(b: AnyBookmark): number {
  const key = bookmarkKey(b);
  let index = -1;
  updateReaderState((s) => {
    const list = ((b.lang === "ja" ? s.jpBookmarks : s.nceBookmarks) ?? []) as (NceBookmark | JpBookmark)[];
    index = list.findIndex((x) => bookmarkKey({ ...x, lang: b.lang } as AnyBookmark) === key);
    if (index >= 0) list.splice(index, 1);
  });
  return index;
}

function restoreBookmark({ item, index }: Removed) {
  const { lang, ...raw } = item;
  updateReaderState((s) => {
    if (lang === "ja") {
      const list = s.jpBookmarks ?? [];
      list.splice(Math.min(index, list.length), 0, raw as JpBookmark);
      s.jpBookmarks = list;
    } else {
      const list = s.nceBookmarks ?? [];
      list.splice(Math.min(index, list.length), 0, raw as NceBookmark);
      s.nceBookmarks = list;
    }
  });
}

function BookmarkList() {
  const state = useReaderState();
  const all = useMemo(() => allBookmarks(state), [state]);
  const [lang, setLang] = useState<Lang | "all">("all");
  const [book, setBook] = useState<BookId | 0>(0);
  const [dueOnly, setDueOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [removed, setRemoved] = useState<Removed | null>(null);

  const due = all.filter(isBookmarkDue).length;
  const bookCounts = new Map<BookId, number>();
  for (const b of all) if (lang === "all" || b.lang === lang) bookCounts.set(bookmarkBook(b), (bookCounts.get(bookmarkBook(b)) || 0) + 1);
  const q = query.trim().toLowerCase();
  const items = all.filter(
    (b) =>
      (lang === "all" || b.lang === lang) &&
      (!book || bookmarkBook(b) === book) &&
      (!dueOnly || isBookmarkDue(b)) &&
      (!q || `${bookmarkText(b)} ${b.meaning || ""} ${b.title || ""} ${b.lessonId || ""} ${b.sentenceId || ""}`.toLowerCase().includes(q)),
  );
  const enCount = all.filter((b) => b.lang === "en").length;

  const remove = (b: AnyBookmark) => setRemoved({ item: b, index: removeBookmark(b) });

  if (!all.length)
    return (
      <>
        <Head total={0} due={0} />
        <div className="nce-empty">
          <Bookmark size={28} />
          <h3>还没有收藏的句子</h3>
          <p>在任意课文的逐句拆解卡片上点击「收藏」，即可跨新概念四册与标日六册汇集到这里回看与间隔复习。</p>
          <a className="btn btn-primary" href={href({ page: "books" })}>
            打开课文目录
          </a>
        </div>
      </>
    );

  return (
    <>
      <Head total={all.length} due={due} />
      {removed && (
        <div className="gr-card gr-undo" role="status">
          <span>已移除收藏 {removed.item.sentenceId}</span>
          <button
            type="button"
            className="chip-btn"
            onClick={() => {
              restoreBookmark(removed);
              setRemoved(null);
            }}
          >
            撤销
          </button>
        </div>
      )}
      <div className="gr-card gr-toolbar gr-toolbar-col">
        <div className="gr-toolbar-row">
          <div className="segmented" role="group" aria-label="按语种筛选">
            {(
              [
                ["all", `全部 (${all.length})`],
                ["en", `英语 (${enCount})`],
                ["ja", `日语 (${all.length - enCount})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={lang === k ? "is-on" : ""}
                onClick={() => {
                  setLang(k);
                  setBook(0);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="gr-search">
            <Search size={15} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="按原文、中文句意或课号筛选收藏…" />
          </label>
        </div>
        <div className="gr-pills" role="group" aria-label="按册筛选难句">
          <button type="button" className={`chip-btn${!book ? " is-on" : ""}`} onClick={() => setBook(0)}>
            全部册
          </button>
          {[...bookCounts.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([b, n]) => (
              <button key={b} type="button" className={`chip-btn${book === b ? " is-on" : ""}`} onClick={() => setBook(b)}>
                {bookFull(b)} ({n})
              </button>
            ))}
          <button type="button" className={`chip-btn${dueOnly ? " is-on" : ""}`} aria-pressed={dueOnly} onClick={() => setDueOnly(!dueOnly)}>
            仅看今日到期 ({due})
          </button>
        </div>
      </div>
      <BookmarkFocus items={all} lang={lang} />
      <div className="gr-bm-list">
        {items.length ? (
          items.map((b) => <BookmarkCard key={`${b.lang}|${bookmarkKey(b)}`} b={b} query={query} onRemove={() => remove(b)} />)
        ) : (
          <p className="gr-card muted">当前筛选条件下没有匹配的难句。</p>
        )}
      </div>
    </>
  );
}

function Head({ total, due }: { total: number; due: number }) {
  return (
    <header className="page-head">
      <p className="eyebrow">难句收藏本 · SRS 复习</p>
      <h1 className="gr-title">难句收藏本</h1>
      <p className="lede">
        共收藏 {total} 条跨册难句，其中今日到期 <strong>{due}</strong> 条。按 D1/D3/D7/D14/D30 安排中译英 / 中译日主动召回。
      </p>
      {total > 0 && (
        <div className="gr-actions">
          <a className="btn btn-terra" href={href({ page: "bookmarks", review: true })}>
            <BrainCircuit size={16} /> {due ? `开始主动召回复习（到期 ${due} 条）` : "全部再练一轮"}
          </a>
          <a className="btn btn-ghost" href={href({ page: "me" })}>
            备份收藏
          </a>
        </div>
      )}
    </header>
  );
}

function BookmarkCard({ b, query, onRemove }: { b: AnyBookmark; query: string; onRemove: () => void }) {
  const book = bookmarkBook(b);
  const isDue = isBookmarkDue(b);
  const audio = bookmarkAudioUrl(b);
  const text = bookmarkText(b);
  return (
    <article className="gr-card gr-bm">
      <div className="gr-sent-head">
        <span className="muted">
          {bookFull(book)} · {b.lessonId}
          {b.title ? ` · ${b.title}` : ""} · {b.sentenceId} · <strong className={isDue ? "gr-due" : ""}>{isDue ? "今日到期" : `下次复习 ${b.due}`}</strong>
        </span>
        <button type="button" className="chip-btn gr-bm-remove" onClick={onRemove}>
          <X size={13} /> 取消收藏
        </button>
      </div>
      <p className="gr-sent-text" lang={b.lang}>
        <Mark text={text} query={query} />
      </p>
      <p className="gr-sent-zh">
        <Mark text={b.meaning || ""} query={query} />
      </p>
      <div className="gr-actions">
        {audio && (
          <>
            <button type="button" className="chip-btn" onClick={() => void play(audio, text, "us", 1)}>
              <Volume2 size={14} /> 听原句
            </button>
            <button type="button" className="chip-btn" onClick={() => void play(audio, text, "us", 0.8)}>
              <Turtle size={14} /> 慢速
            </button>
          </>
        )}
        <a className="link" href={href({ page: "read", book, lesson: b.lessonId, s: b.sentenceId })}>
          去原句精讲 <ArrowRight size={13} />
        </a>
      </div>
    </article>
  );
}
