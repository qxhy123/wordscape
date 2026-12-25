// 书房：六册教材课文短读（原 assets/reading.js），词语可直接进入词卡。
import { ArrowLeft, Check, Eye, EyeOff, Search, Volume2 } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { jvHref, loadReading, wordHref } from "./data";
import { speakJapaneseText, stopSpeech } from "./audio";
import { useAllWords, useAsync } from "./hooks";
import { markPassageRead, useVocabState } from "./store";
import { buildSurfaceIndex, tokenize } from "./tokenize";
import type { ReadingBook, ReadingData, ReadingParagraph, ReadingPassage, VocabWord } from "./types";

const PAGE = 36;
const shortBook = (book: ReadingBook | undefined) => (book ? book.title.replace("标准日本语 · ", "") : "");

export function ReadingView({ passageId }: { passageId: string }) {
  const reading = useAsync(() => loadReading(), []);
  if (reading.error) return <div className="jv-empty">{reading.error}</div>;
  if (!reading.data) return <div className="jv-loading">正在载入书房…</div>;
  return passageId ? <Reader data={reading.data} passageId={passageId} /> : <ReadingList data={reading.data} />;
}

function ReadingList({ data }: { data: ReadingData }) {
  const state = useVocabState();
  const [level, setLevel] = useState("all");
  const [book, setBook] = useState("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const query = useDeferredValue(q).trim().toLowerCase();
  const isRead = (id: string) => Boolean(state.reading[id]?.read);
  const levels = ["all", ...new Set(data.books.map((item) => item.level))];
  const booksById = useMemo(() => new Map(data.books.map((item) => [item.id, item])), [data.books]);
  const filtered = useMemo(
    () =>
      data.passages.filter((passage) => {
        if (level !== "all" && passage.level !== level) return false;
        if (book !== "all" && passage.book !== book) return false;
        if (!query) return true;
        const hay =
          `${passage.title} ${passage.lessonTitle} ${passage.lessonLabel} ${passage.bookTitle} ${passage.paragraphs.map((p) => `${p.j} ${p.c || ""}`).join(" ")}`.toLowerCase();
        return hay.includes(query);
      }),
    [data.passages, level, book, query],
  );
  const shown = filtered.slice(0, limit);
  const readCount = data.passages.filter((passage) => isRead(passage.id)).length;
  const totalChars = data.passages.reduce((sum, passage) => sum + passage.chars, 0);

  return (
    <div className="jv-reading">
      <section className="jv-reading-hero">
        <div>
          <p className="eyebrow">六册教材 · 离线短读</p>
          <h1 className="jv-title">把课文读成自己的语感。</h1>
          <p className="lede">从对话到短文，按级别或教材挑一篇。先读日文，再展开中文；词语可直接进入词卡。</p>
        </div>
        <div className="jv-reading-stats">
          <span><b>{data.passages.length}</b>篇短读</span>
          <span><b>{readCount}</b>篇已读</span>
          <span><b>{Math.round(totalChars / 1000)}k</b>日文字符</span>
        </div>
      </section>
      <section className="jv-toolbar">
        <div className="jv-filter-row">
          <span className="jv-filter-label">级别</span>
          <div className="chips">
            {levels.map((item) => (
              <button
                key={item}
                type="button"
                className={`chip-btn ${level === item ? "is-on" : ""}`}
                onClick={() => {
                  setLevel(item);
                  setLimit(PAGE);
                }}
              >
                {item === "all" ? "全部级别" : item}
              </button>
            ))}
          </div>
        </div>
        <div className="jv-filter-row">
          <span className="jv-filter-label">教材</span>
          <select
            className="jv-select"
            value={book}
            onChange={(event) => {
              setBook(event.target.value);
              setLimit(PAGE);
            }}
          >
            <option value="all">全部教材</option>
            {data.books.map((item) => (
              <option key={item.id} value={item.id}>
                {shortBook(item)}
              </option>
            ))}
          </select>
        </div>
        <label className="jv-search">
          <Search size={17} />
          <input
            type="search"
            value={q}
            placeholder="输入标题、课名或日文片段"
            aria-label="查找篇名或课文"
            onChange={(event) => {
              setQ(event.target.value);
              setLimit(PAGE);
            }}
          />
        </label>
      </section>
      <div className="jv-section-head">
        <h2 className="jv-h2">短读目录</h2>
        <span className="muted">
          {filtered.length} 篇 · 已读 {readCount} / {data.passages.length}
        </span>
      </div>
      {shown.length ? (
        <div className="jv-reading-grid">
          {shown.map((passage) => (
            <a key={passage.id} className={`jv-reading-card ${isRead(passage.id) ? "is-read" : ""}`} href={jvHref(["reading", passage.id])}>
              <div className="jv-reading-meta">
                <span className="chip">{passage.level}</span>
                <span className="chip">{shortBook(booksById.get(passage.book))}</span>
                {isRead(passage.id) && <span className="chip jv-chip-ok">已读</span>}
              </div>
              <h3 lang="ja">{passage.title}</h3>
              <p lang="ja">{passage.excerpt}</p>
              <div className="jv-reading-foot muted">
                <span>
                  {passage.lessonLabel} · {passage.lessonTitle}
                </span>
                <span>
                  {passage.chars} 字 · {passage.minutes} 分钟
                </span>
              </div>
            </a>
          ))}
        </div>
      ) : (
        <div className="jv-empty">没有找到符合条件的短读。</div>
      )}
      {shown.length < filtered.length && (
        <div className="jv-more">
          <button className="btn btn-ghost" type="button" onClick={() => setLimit((n) => n + PAGE)}>
            再显示 {Math.min(PAGE, filtered.length - shown.length)} 篇
          </button>
        </div>
      )}
    </div>
  );
}

function Paragraph({ paragraph, surfaces, showCn }: { paragraph: ReadingParagraph; surfaces: Map<string, VocabWord> | null; showCn: boolean }) {
  const tokens = surfaces ? tokenize(paragraph.j, surfaces) : null;
  return (
    <article className={`jv-paragraph ${paragraph.kind === "dialogue" ? "is-dialogue" : ""}`}>
      {paragraph.speaker && <span className="jv-speaker" lang="ja">{paragraph.speaker}</span>}
      <p className="jv-paragraph-jp" lang="ja">
        {tokens
          ? tokens.map((token, index) =>
              token.word ? (
                <a key={index} className="jv-token" href={wordHref(token.word.id)} title={`${token.word.reading} · ${token.word.meanings[0] || ""}`}>
                  {token.text}
                </a>
              ) : (
                token.text
              ),
            )
          : paragraph.j}
      </p>
      {showCn && paragraph.c && <p className="jv-paragraph-cn">{paragraph.c}</p>}
    </article>
  );
}

function Reader({ data, passageId }: { data: ReadingData; passageId: string }) {
  const state = useVocabState();
  const [showCn, setShowCn] = useState(false);
  const all = useAllWords(true);
  const surfaces = useMemo(() => (all.words.length ? buildSurfaceIndex(all.words) : null), [all.words]);
  const index = data.passages.findIndex((passage) => passage.id === passageId);
  const passage: ReadingPassage | undefined = data.passages[index];

  useEffect(() => {
    window.scrollTo({ top: 0 });
    return () => stopSpeech();
  }, [passageId]);

  if (!passage) {
    return (
      <section className="jv-head">
        <h1 className="jv-title">没有找到这篇短读</h1>
        <a className="btn btn-ghost jv-mt" href={jvHref(["reading"])}>返回书房</a>
      </section>
    );
  }
  const read = Boolean(state.reading[passage.id]?.read);
  const prev = data.passages[index - 1];
  const next = data.passages[index + 1];
  return (
    <div className="jv-reader">
      <a className="jv-back" href={jvHref(["reading"])}>
        <ArrowLeft size={15} /> 返回书房
      </a>
      <header className="jv-reader-head">
        <p className="eyebrow">
          {passage.level} · {passage.bookTitle}
        </p>
        <h1 className="jv-title" lang="ja">{passage.title}</h1>
        <p className="muted">
          {passage.lessonLabel} · {passage.lessonTitle} · {passage.chars} 字 · 约 {passage.minutes} 分钟
        </p>
        <div className="jv-actions">
          <button className="btn btn-ghost" type="button" onClick={() => setShowCn((v) => !v)}>
            {showCn ? <EyeOff size={16} /> : <Eye size={16} />} {showCn ? "隐藏中文" : "显示中文"}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => void speakJapaneseText(passage.paragraphs.map((p) => p.j).join("。"))}>
            <Volume2 size={16} /> 朗读本篇
          </button>
          <button className={`btn ${read ? "btn-ghost" : "btn-primary"}`} type="button" disabled={read} onClick={() => markPassageRead(passage.id)}>
            {read ? <><Check size={16} /> 已读</> : "标记已读"}
          </button>
        </div>
      </header>
      <section className="jv-reader-text">
        {passage.paragraphs.map((paragraph, i) => (
          <Paragraph key={i} paragraph={paragraph} surfaces={surfaces} showCn={showCn} />
        ))}
      </section>
      <nav className="jv-pager" aria-label="相邻短读">
        {prev ? (
          <a href={jvHref(["reading", prev.id])}>
            <small>上一篇</small>
            <b lang="ja">{prev.title}</b>
          </a>
        ) : (
          <span />
        )}
        {next ? (
          <a className="is-next" href={jvHref(["reading", next.id])}>
            <small>下一篇</small>
            <b lang="ja">{next.title}</b>
          </a>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}
