import { Search, Star } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { go } from "../lib/router";
import { toast } from "../ui/Toast";
import { LevelBadge, StatusPill, Thumb } from "./Bits";
import { BOOK_FULL_NAMES, BOOK_NAMES, LEVELS, loadLessonVocab, wordHref } from "./data";
import { useAsync, useWordPool } from "./hooks";
import { startLessonSession } from "./session";
import { isMastered, todayISO, wordStatus } from "./srs";
import { useVocabState } from "./store";
import type { ImageIndex, Level, VocabMeta, VocabWord } from "./types";

type StatusFilter = "all" | "new" | "learning" | "mastered" | "saved";
const PAGE = 80;

export function AtlasView({
  meta,
  images,
  initialQ,
  initialLevel,
  lessonKey,
}: {
  meta: VocabMeta;
  images: ImageIndex | null;
  initialQ: string;
  initialLevel: Level | "ALL" | "";
  lessonKey: string;
}) {
  const state = useVocabState();
  const [q, setQ] = useState(initialQ);
  const [level, setLevel] = useState<Level | "ALL">(
    initialLevel || (initialQ || lessonKey ? "ALL" : state.settings.level),
  );
  const [status, setStatus] = useState<StatusFilter>("all");
  const [book, setBook] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const query = useDeferredValue(q).trim().toLowerCase();

  useEffect(() => {
    setQ(initialQ);
    if (initialQ || lessonKey) setLevel(initialLevel || "ALL");
    setLimit(PAGE);
  }, [initialQ, initialLevel, lessonKey]);

  // 标日课文筛选（原 #atlas?lesson=<book>-<lesson>）：只保留本课匹配到的词条。
  const lesson = useAsync(lessonKey ? () => loadLessonVocab(lessonKey) : null, [lessonKey]);
  useEffect(() => {
    if (lesson.error) toast("未能载入指定标日课文词表。", "warn");
  }, [lesson.error]);
  const lessonIds = useMemo(() => (lesson.data ? new Set(lesson.data.words.map((w) => w.id)) : null), [lesson.data]);
  const lessonLevels = lesson.data
    ? LEVELS.filter((lv) => lesson.data?.words.some((w) => w.lv === lv))
    : lessonKey && !lesson.error
      ? []
      : null;

  // 只按需加载当前所选级别；“全部”时加载五个级别（课文筛选时只加载本课涉及的级别）。
  const pool = useWordPool(level === "ALL" ? (lessonLevels ?? LEVELS) : [level]);

  const filtered = useMemo(() => {
    return pool.words.filter((word: VocabWord) => {
      if (lessonIds && !lessonIds.has(word.id)) return false;
      const card = state.cards[word.id];
      if (status === "new" && card?.introduced) return false;
      if (status === "learning" && wordStatus(card) !== "learning") return false;
      if (status === "mastered" && !isMastered(card)) return false;
      if (status === "saved" && !card?.saved) return false;
      if (book !== "all" && !(word.books || []).includes(book)) return false;
      if (!query) return true;
      const hay = [word.word, word.reading, word.romaji, word.pos, ...word.meanings, ...(word.forms || [])]
        .join(" ")
        .toLowerCase();
      return hay.includes(query);
    });
  }, [pool.words, state.cards, status, book, query, lessonIds]);

  const shown = filtered.slice(0, limit);
  const studyLesson = () => {
    const today = todayISO();
    const pending = filtered.filter((w) => {
      const card = state.cards[w.id];
      return !card?.introduced || card.due <= today;
    });
    startLessonSession((pending.length ? pending : filtered).map((w) => w.id)).catch(() => toast("词库载入失败", "warn"));
  };

  return (
    <div className="jv-atlas">
      <header className="jv-head">
        <p className="eyebrow">Vocabulary Atlas</p>
        <h1 className="jv-title" lang="ja">
          語彙図鑑
        </h1>
        <p className="lede">
          {meta.total} 个按 JLPT 级别整理的日文词条，带假名、罗马字、中文释义和《标准日本语》教材出处。搜索可以直接输入汉字、假名、罗马字或中文。
        </p>
      </header>

      <section className="jv-toolbar" aria-label="筛选">
        <label className="jv-search">
          <Search size={17} />
          <input
            type="search"
            value={q}
            placeholder="搜索：会う / あう / au / 见面"
            autoComplete="off"
            onChange={(event) => {
              setQ(event.target.value);
              setLimit(PAGE);
            }}
          />
        </label>
        <div className="chips">
          <button
            type="button"
            className={`chip-btn ${level === "ALL" ? "is-on" : ""}`}
            onClick={() => {
              setLevel("ALL");
              setLimit(PAGE);
            }}
          >
            全部 <small className="jv-count">{meta.total}</small>
          </button>
          {LEVELS.map((item) => (
            <button
              key={item}
              type="button"
              className={`chip-btn lv lv-${item} ${level === item ? "is-on" : ""}`}
              onClick={() => {
                setLevel(item);
                setLimit(PAGE);
              }}
            >
              {item} <small className="jv-count">{meta.counts[item] || 0}</small>
            </button>
          ))}
        </div>
        <div className="jv-selects">
          <select
            className="jv-select"
            value={status}
            aria-label="学习状态"
            onChange={(event) => {
              setStatus(event.target.value as StatusFilter);
              setLimit(PAGE);
            }}
          >
            <option value="all">全部状态</option>
            <option value="new">未学习</option>
            <option value="learning">学习中</option>
            <option value="mastered">已掌握</option>
            <option value="saved">收藏</option>
          </select>
          <select
            className="jv-select"
            value={book}
            aria-label="教材出处"
            onChange={(event) => {
              setBook(event.target.value);
              setLimit(PAGE);
            }}
          >
            <option value="all">全部教材</option>
            {BOOK_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {lesson.data && (
        <div className="panel jv-lesson-banner">
          <div>
            <strong>
              标日课文筛选：{BOOK_FULL_NAMES[lesson.data.book] || lesson.data.book} · {lesson.data.lesson}
            </strong>
            <p className="muted">共匹配 {filtered.length} 个 N5–N1 词条，可直接按本课开展记忆刷词。</p>
          </div>
          <div className="jv-actions">
            <button className="btn btn-primary jv-btn-sm" type="button" disabled={!filtered.length} onClick={studyLesson}>
              开始本课刷词（{Math.min(20, filtered.length)}）
            </button>
            <button
              className="btn btn-ghost jv-btn-sm"
              type="button"
              onClick={() => go({ page: "tool", tool: "jvocab", rest: ["atlas"], params: {} })}
            >
              退出课文筛选
            </button>
          </div>
        </div>
      )}
      {pool.error ? (
        <div className="jv-empty">{pool.error}</div>
      ) : pool.loading || lesson.loading ? (
        <div className="jv-loading">正在载入 {level === "ALL" ? "N5–N1" : level} 词库…</div>
      ) : (
        <>
          <div className="jv-atlas-count muted">
            <span>
              共 {filtered.length} 个词 · 当前显示 {shown.length} 个
            </span>
            <span>{level === "ALL" ? "N5–N1" : level}</span>
          </div>
          <div className="jv-grid">
            {shown.map((word) => {
              const card = state.cards[word.id];
              return (
                <a key={word.id} className="jv-tile" href={wordHref(word.id)}>
                  <div className="jv-tile-art">
                    <Thumb wordId={word.id} images={images} size="thumb" alt={`${word.word} 插画`} />
                    <span className="jv-tile-badges">
                      <LevelBadge level={word.level} />
                      {card?.saved && (
                        <span className="jv-save-dot" title="已收藏">
                          <Star size={12} fill="currentColor" />
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="jv-tile-main">
                    <strong lang="ja">{word.word}</strong>
                    <span lang="ja">{word.reading}</span>
                    <p>{word.meanings.slice(0, 2).join("；")}</p>
                  </div>
                  <div className="jv-tile-foot">
                    <span>{word.pos}</span>
                    <StatusPill status={wordStatus(card)} />
                  </div>
                </a>
              );
            })}
          </div>
          {filtered.length === 0 && <div className="jv-empty">没有符合条件的词。换个关键词或级别试试。</div>}
          {filtered.length > shown.length && (
            <div className="jv-more">
              <button className="btn btn-ghost" type="button" onClick={() => setLimit((n) => n + PAGE)}>
                再看 {Math.min(PAGE, filtered.length - shown.length)} 个
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
