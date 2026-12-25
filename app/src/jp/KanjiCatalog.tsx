/* 课文汉字索引：搜索、册课筛选、字类、排序与分页字卡。 */
import { useDeferredValue, useMemo, useState } from "react";
import { kindLabel, normalizeKana, primaryWord, scopeMatches, type KanjiIndex } from "./kanjiModel";
import type { KanjiProgress } from "./kanjiProgress";
import { JP_BOOK_SHORT } from "./shared";
import type { KanjiBook } from "./types";

const PAGE_SIZE = 48;

export function LessonOptions({ books, book }: { books: KanjiBook[]; book: string }) {
  const chosen = books.filter((item) => book === "all" || item.id === book);
  return (
    <>
      <option value="all">全部课程</option>
      {chosen.flatMap((item) =>
        item.lessons.map((lesson) => (
          <option key={`${item.id}/${lesson.id}`} value={`${item.id}/${lesson.id}`}>
            {(chosen.length > 1 ? `${JP_BOOK_SHORT[item.id] || item.title} · ` : "") + `${lesson.id} ${lesson.title}`}
          </option>
        )),
      )}
    </>
  );
}

export function BookOptions({ books }: { books: KanjiBook[] }) {
  return (
    <>
      <option value="all">全部六册</option>
      {books.map((book) => (
        <option key={book.id} value={book.id}>
          {JP_BOOK_SHORT[book.id] || book.title}
        </option>
      ))}
    </>
  );
}

export function KanjiCatalog({
  index,
  progress,
  selected,
  notice,
  onSelect,
}: {
  index: KanjiIndex;
  progress: KanjiProgress;
  selected: string | null;
  notice: string;
  onSelect: (character: string) => void;
}) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [book, setBook] = useState("all");
  const [lesson, setLesson] = useState("all");
  const [kind, setKind] = useState("all");
  const [order, setOrder] = useState("source");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = normalizeKana(deferredQuery).toLowerCase();
    const list = index.data.characters.filter(
      (c) =>
        ((book === "all" && lesson === "all") || scopeMatches(c.courses, book, lesson)) &&
        (kind === "all" || c.kind === kind) &&
        (!q || (index.searchIndex.get(c.character) || "").includes(q)),
    );
    if (order === "frequency") list.sort((a, b) => b.frequency - a.frequency);
    return list;
  }, [index, deferredQuery, book, lesson, kind, order]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE_SIZE;
  const items = filtered.slice(start, start + PAGE_SIZE);
  const reset = () => setPage(0);
  const turn = (delta: number) => {
    setPage(current + delta);
    document.getElementById("characters")?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <div className="jpt-tools">
        <label className="jpt-field jpt-grow">
          <span>搜索字、假名、例词</span>
          <input
            className="jpt-input"
            type="search"
            placeholder="例如：学、がく、学校"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              reset();
            }}
          />
        </label>
        <label className="jpt-field">
          <span>册别</span>
          <select
            className="jpt-select"
            value={book}
            onChange={(e) => {
              setBook(e.target.value);
              setLesson("all");
              reset();
            }}
          >
            <BookOptions books={index.data.books} />
          </select>
        </label>
        <label className="jpt-field">
          <span>课程</span>
          <select className="jpt-select" value={lesson} onChange={(e) => (setLesson(e.target.value), reset())}>
            <LessonOptions books={index.data.books} book={book} />
          </select>
        </label>
        <label className="jpt-field">
          <span>字类</span>
          <select className="jpt-select" value={kind} onChange={(e) => (setKind(e.target.value), reset())}>
            <option value="all">全部原文字形</option>
            <option value="kanji">日语汉字</option>
            <option value="chinese-quote">中文引用字</option>
            <option value="iteration">迭字符</option>
          </select>
        </label>
        <label className="jpt-field">
          <span>排列</span>
          <select className="jpt-select" value={order} onChange={(e) => (setOrder(e.target.value), reset())}>
            <option value="source">课文出现顺序</option>
            <option value="frequency">原文字频从高到低</option>
          </select>
        </label>
      </div>
      <div className="jpt-summary">
        <p role="status" aria-live="polite">
          {notice ||
            (filtered.length
              ? `找到 ${filtered.length} 个字形 · 当前 ${start + 1}–${start + items.length}`
              : "没有符合当前条件的字形")}
        </p>
        <p className="jpt-muted">每页 48 字 · 点击字卡查看讲解</p>
      </div>
      <div className="jpt-kanji-grid" aria-label="汉字列表">
        {items.length ? (
          items.map((c) => {
            const on = (c.on || []).slice(0, 2).join("・");
            const kun = (c.kun || []).slice(0, 2).join("・");
            const word = primaryWord(index, c);
            const known = Boolean(word && (progress[word.id]?.streak || 0) >= 2);
            return (
              <button
                key={c.character}
                type="button"
                className={`jpt-kanji-cell${known ? " is-known" : ""}${selected === c.character ? " is-selected" : ""}`}
                aria-pressed={selected === c.character}
                aria-label={`${c.character}，${kindLabel(c)}，打开读音与例词`}
                title={known ? "主例词已在客观题连续答对两次" : "点击查看读音与例词"}
                onClick={() => onSelect(c.character)}
              >
                <span className="jpt-kanji-char" lang="ja">
                  {c.character}
                </span>
                {c.kind === "kanji" ? (
                  <>
                    {on && <span className="jpt-kanji-read" lang="ja">音 {on}</span>}
                    {kun && <span className="jpt-kanji-read" lang="ja">训 {kun}</span>}
                    {!on && !kun && <span className="jpt-kanji-read">结合词语读音</span>}
                  </>
                ) : (
                  <span className="jpt-badge is-special">{kindLabel(c)}</span>
                )}
                <span className="jpt-kanji-freq">原文 {Number(c.frequency) || 0} 次</span>
              </button>
            );
          })
        ) : (
          <p className="jpt-empty">试试清空搜索词，或把册别、课程改为全部。</p>
        )}
      </div>
      <nav className="jpt-pager" aria-label="汉字列表分页">
        <button type="button" className="btn btn-ghost btn-sm" disabled={current === 0} onClick={() => turn(-1)}>
          ← 上一页
        </button>
        <span aria-live="polite">
          {filtered.length ? current + 1 : 0} / {filtered.length ? pages : 0} 页
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={!filtered.length || current >= pages - 1}
          onClick={() => turn(1)}
        >
          下一页 →
        </button>
      </nav>
    </>
  );
}
