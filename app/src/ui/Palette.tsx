import { BookOpen, CornerDownLeft, Quote, Search } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Atlas, BookId, UnitSummary, WordRef } from "../atlas/types";
import { useAtlas } from "../atlas/context";
import { loadPrivate } from "../course/data";
import { bookFull, rowBook, searchName, type Lang, type SearchIndex } from "../grammar/shared";
import { go, openWord } from "../lib/router";
import { isChinese, matchSense, searchAtlas } from "../lib/search";
import { levelClass } from "./EntryView";
import { Illustration } from "./Illustration";

interface SentenceHit {
  book: BookId;
  lesson: string;
  sid: string;
  text: string;
  zh: string;
  title: string;
  lang: Lang;
}
type PaletteItem =
  | { kind: "lesson"; key: string; unit: UnitSummary }
  | { kind: "word"; key: string; word: WordRef }
  | { kind: "sentence"; key: string; hit: SentenceHit };

// 跨册逐句检索（新概念 1–4 + 标日六册）：原文、中文、课题、课号、句号与语法标签做子串匹配。
const SENTENCE_LIMIT = 40;
type Indexes = { lang: Lang; idx: SearchIndex }[];
let indexesPromise: Promise<Indexes> | null = null;
const loadIndexes = () =>
  (indexesPromise ??= Promise.all(
    (["en", "ja"] as Lang[]).map((lang) => loadPrivate<SearchIndex>(searchName(lang)).then((idx) => ({ lang, idx }))),
  ).catch((e) => {
    indexesPromise = null;
    throw e;
  }));

function searchSentences(indexes: Indexes, raw: string): SentenceHit[] {
  const q = raw.trim().toLowerCase();
  if (q.length < 2) return [];
  const out: SentenceHit[] = [];
  for (const { lang, idx } of indexes) {
    for (const [vol, lid, sid, text, zh, tags] of idx.items) {
      const title = idx.lessons[`${vol}|${lid}`] || "";
      const hay = `${text} ${zh} ${title} ${lid} ${sid} ${tags.map((i) => idx.tags[i]).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) continue;
      out.push({ book: rowBook(lang, vol), lesson: lid, sid, text, zh, title, lang });
      if (out.length >= SENTENCE_LIMIT) return out;
    }
  }
  return out;
}

const ZH_BOOK: Record<string, number> = {
  "一": 1,
  "二": 2,
  "三": 3,
  "四": 4,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
};

function searchUnits(atlas: Atlas, raw: string, limit = 8): UnitSummary[] {
  const q = raw.trim().toLowerCase();
  if (!q) return [];

  // Parse explicit book+lesson forms: "b2-01", "b2 12", "nce2 5", "2-15", "第二册 10", "book 3 lesson 4"
  let bookFilter: number | null = null;
  let numFilter: number | null = null;

  const bookLessonMatch = q.match(
    /^(?:nce\s*|book\s*|b|第)?([1-4一二三四])(?:册)?[\s\-_.:/]+(?:lesson\s*|l|第)?(\d{1,3})课?$/i,
  );
  if (bookLessonMatch) {
    bookFilter = ZH_BOOK[bookLessonMatch[1]] ?? null;
    numFilter = parseInt(bookLessonMatch[2], 10);
  } else {
    const bookOnlyMatch = q.match(/^(?:nce\s*|book\s*|b|第)([1-4一二三四])册?$/i);
    if (bookOnlyMatch) {
      bookFilter = ZH_BOOK[bookOnlyMatch[1]] ?? null;
    } else {
      const lessonOnlyMatch = q.match(/^(?:lesson\s*|l|第)?(\d{1,3})课?$/i);
      if (lessonOnlyMatch) {
        numFilter = parseInt(lessonOnlyMatch[1], 10);
      }
    }
  }

  const hits: [number, UnitSummary][] = [];
  for (const u of atlas.units) {
    let score = 0;
    const idLower = u.id.toLowerCase();
    const enLower = u.titleEn.toLowerCase();
    const zhLower = u.titleZh.toLowerCase();
    const labelLower = u.lessonLabel.toLowerCase();

    if (idLower === q) {
      score = 1200;
    } else if (bookFilter !== null && numFilter !== null) {
      if (u.book === bookFilter) {
        if (u.lessonFrom === numFilter || u.num === numFilter) score = 1100;
        else if (numFilter >= u.lessonFrom && numFilter <= u.lessonTo) score = 1050;
      }
    } else if (bookFilter !== null) {
      if (u.book === bookFilter) score = 500 - u.num;
    } else if (numFilter !== null) {
      if (u.lessonFrom === numFilter) score = 900 - u.book * 10;
      else if (numFilter >= u.lessonFrom && numFilter <= u.lessonTo) score = 860 - u.book * 10;
      else if (u.num === numFilter) score = 820 - u.book * 10;
    }

    if (enLower === q || zhLower === q) {
      score = Math.max(score, 1000);
    } else if (enLower.startsWith(q) || zhLower.startsWith(q)) {
      score = Math.max(score, 720 - enLower.length);
    } else if (enLower.includes(q)) {
      score = Math.max(score, 460 - enLower.indexOf(q));
    } else if (zhLower.includes(q)) {
      score = Math.max(score, 480 - zhLower.indexOf(q));
    } else if (labelLower.includes(q) || idLower.startsWith(q)) {
      score = Math.max(score, 420);
    }

    if (score > 0) hits.push([score, u]);
  }

  hits.sort((a, b) => b[0] - a[0] || a[1].book - b[1].book || a[1].num - b[1].num);
  return hits.slice(0, limit).map((h) => h[1]);
}

export function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const atlas = useAtlas();
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const term = deferredQ.trim();
  const [indexes, setIndexes] = useState<Indexes | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  useEffect(() => {
    if (!open || indexes) return;
    loadIndexes().then(setIndexes, (e: Error) => setIndexError(e.message));
  }, [open, indexes]);

  const { lessonItems, wordItems, sentenceItems, items } = useMemo(() => {
    const none = [] as PaletteItem[];
    if (!term) return { lessonItems: none, wordItems: none, sentenceItems: none, items: none };
    const words = searchAtlas(atlas, deferredQ, 24);
    const lessonLimit = words.length > 0 ? 6 : 12;
    const lessons = searchUnits(atlas, deferredQ, lessonLimit);
    const lItems: PaletteItem[] = lessons.map((unit) => ({ kind: "lesson", key: `l-${unit.id}`, unit }));
    const wItems: PaletteItem[] = words.map((word) => ({ kind: "word", key: `w-${word.id}`, word }));
    const sItems: PaletteItem[] = indexes
      ? searchSentences(indexes, deferredQ).map((hit) => ({ kind: "sentence", key: `s-${hit.book}-${hit.sid}`, hit }))
      : [];
    return {
      lessonItems: lItems,
      wordItems: wItems,
      sentenceItems: sItems,
      items: [...lItems, ...wItems, ...sItems],
    };
  }, [atlas, deferredQ, term, indexes]);

  // When a hit comes from a later sense (缠绕 on `wind`), show that sense, not the first one.
  const gloss = (w: WordRef) => (isChinese(term) ? (matchSense(w, term)?.sense ?? w.zh) : w.zh);

  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [open]);

  useEffect(() => setSel(0), [deferredQ]);

  useEffect(() => {
    if (!open || !items[sel]) return;
    const el = listRef.current?.querySelector<HTMLElement>(`#pal-${CSS.escape(items[sel].key)}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [open, sel, items]);

  if (!open) return null;

  const pick = (item: PaletteItem) => {
    onClose();
    if (item.kind === "lesson") go({ page: "lesson", id: item.unit.id }, null);
    else if (item.kind === "sentence") go({ page: "read", book: item.hit.book, lesson: item.hit.lesson, s: item.hit.sid }, null);
    else openWord(item.word.id);
  };

  return (
    <div className="palette-root" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="搜索课文与单词">
        <label className="palette-input">
          <Search size={20} />
          <input
            ref={input}
            value={q}
            placeholder="搜索课文、单词，或跨十册搜原句 / 句意 / 语法点（如 be obliged to、倒装）"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => (items.length ? Math.min(items.length - 1, s + 1) : 0));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(0, s - 1));
              }
              if (e.key === "Enter" && items[sel]) pick(items[sel]);
            }}
            aria-controls="palette-list"
            aria-activedescendant={items[sel] ? `pal-${items[sel].key}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>Esc</kbd>
        </label>
        <ul ref={listRef} id="palette-list" className="palette-list" role="listbox">
          {lessonItems.length > 0 && (
            <li
              className="palette-group"
              role="presentation"
              style={{
                padding: "6px 10px 4px",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.08em",
                color: "var(--ink-3)",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <BookOpen size={12} aria-hidden="true" />
              新概念课文 ({lessonItems.length})
            </li>
          )}
          {lessonItems.map((item, idx) => {
            if (item.kind !== "lesson") return null;
            const u = item.unit;
            const active = idx === sel;
            return (
              <li
                key={item.key}
                id={`pal-${item.key}`}
                role="option"
                aria-selected={active}
                className={active ? "is-sel" : ""}
                onMouseEnter={() => setSel(idx)}
                onClick={() => pick(item)}
              >
                <span
                  className={`chip chip-level ${levelClass(atlas.cefr[u.book - 1])}`}
                  style={{
                    width: 44,
                    height: 36,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 10,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  B{u.book}·{u.num}
                </span>
                <span className="palette-word" lang="en" style={{ fontSize: 16 }}>
                  {u.titleEn}
                </span>
                <span className="palette-zh">
                  {u.lessonLabel} · {u.titleZh}
                </span>
                {active && <CornerDownLeft size={15} className="palette-enter" />}
              </li>
            );
          })}

          {wordItems.length > 0 && (
            <li
              className="palette-group"
              role="presentation"
              style={{
                padding: lessonItems.length > 0 ? "10px 10px 4px" : "6px 10px 4px",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.08em",
                color: "var(--ink-3)",
              }}
            >
              核心词条 ({wordItems.length})
            </li>
          )}
          {wordItems.map((item, j) => {
            if (item.kind !== "word") return null;
            const w = item.word;
            const idx = lessonItems.length + j;
            const active = idx === sel;
            return (
              <li
                key={item.key}
                id={`pal-${item.key}`}
                role="option"
                aria-selected={active}
                className={active ? "is-sel" : ""}
                onMouseEnter={() => setSel(idx)}
                onClick={() => pick(item)}
              >
                <Illustration src={atlas.img(w, "thumb")} word={w.word} topic={w.topic} className="palette-thumb" />
                <span className="palette-word" lang="en">
                  {w.word}
                </span>
                <span className="palette-zh">{gloss(w)}</span>
                {active && <CornerDownLeft size={15} className="palette-enter" />}
              </li>
            );
          })}

          {sentenceItems.length > 0 && (
            <li className="palette-group palette-group-sentences" role="presentation">
              <Quote size={12} aria-hidden="true" />
              课文原句{sentenceItems.length >= SENTENCE_LIMIT ? `（前 ${SENTENCE_LIMIT} 条）` : ` (${sentenceItems.length})`}
            </li>
          )}
          {sentenceItems.map((item, j) => {
            if (item.kind !== "sentence") return null;
            const h = item.hit;
            const idx = lessonItems.length + wordItems.length + j;
            const active = idx === sel;
            return (
              <li
                key={item.key}
                id={`pal-${item.key}`}
                role="option"
                aria-selected={active}
                className={`palette-sentence${active ? " is-sel" : ""}`}
                onMouseEnter={() => setSel(idx)}
                onClick={() => pick(item)}
              >
                <span className="palette-sentence-meta">
                  {bookFull(h.book)} · {h.lesson} {h.title} · {h.sid}
                </span>
                <span className="palette-sentence-text" lang={h.lang}>
                  {h.text}
                </span>
                <span className="palette-zh">{h.zh}</span>
                {active && <CornerDownLeft size={15} className="palette-enter" />}
              </li>
            );
          })}
          {term && indexError && <li className="palette-empty">原句检索读取失败：{indexError}</li>}

          {term && !items.length && <li className="palette-empty">没有找到与「{term}」匹配的课文、词条或原句</li>}
          {!q && (
            <li className="palette-hint">
              {atlas.units.length} 篇课文 · {atlas.count.toLocaleString()} 个词条
              {indexes ? ` · ${indexes.reduce((n, i) => n + i.idx.items.length, 0).toLocaleString()} 句原文` : ""} · 支持课号（b2-01 / L12）、课文名、中英词义、原句与语法点搜索 · <kbd>↑</kbd>
              <kbd>↓</kbd> 选择 <kbd>↵</kbd> 打开
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
