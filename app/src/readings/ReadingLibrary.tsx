import { BookOpen, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { hintOnce } from "../store/hints";
import { useAtlas } from "../atlas/context";
import { href } from "../lib/router";
import { readingCefrName, type ReadingItem } from "./data";
import { useReadingProgress } from "./store";

const PAGE_STEP = 60;
type StatusFilter = "all" | "unread" | "read" | "quizzed";

function readHref(id: string) {
  return href({ page: "tool", tool: "readings", rest: [id], params: {} });
}

export function ReadingLibrary({ items }: { items: ReadingItem[] }) {
  const atlas = useAtlas();
  const progress = useReadingProgress();
  const [query, setQuery] = useState("");
  const [cefr, setCefr] = useState("all");
  const [topic, setTopic] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [limit, setLimit] = useState(PAGE_STEP);
  useEffect(() => hintOnce("read"), []);

  const topicNames = useMemo(() => {
    const used = new Set(items.map((i) => i.topic));
    return atlas.topics.filter(([key]) => used.has(key));
  }, [items, atlas.topics]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (cefr !== "all" && String(item.cefr) !== cefr) return false;
      if (topic !== "all" && item.topic !== topic) return false;
      if (status === "read" && !progress.read[item.id]) return false;
      if (status === "unread" && progress.read[item.id]) return false;
      if (status === "quizzed" && !progress.quizzes[item.id]) return false;
      if (!q) return true;
      const hay = `${item.title} ${item.titleZh} ${item.id} ${(item.ids || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, progress.read, progress.quizzes, query, cefr, topic, status]);

  const shown = filtered.slice(0, limit);
  const hasFilters = query !== "" || cefr !== "all" || topic !== "all" || status !== "all";
  const readCount = Object.keys(progress.read).length;
  const quizCount = Object.keys(progress.quizzes).length;
  const next = items.find((item) => !progress.read[item.id]) || items[0] || null;
  const topicName = (slug: string) => atlas.topics.find(([k]) => k === slug)?.[1] ?? slug;
  const wordName = (id: string) => atlas.byId.get(id)?.word ?? id;

  const clearFilters = () => {
    setQuery("");
    setCefr("all");
    setTopic("all");
    setStatus("all");
    setLimit(PAGE_STEP);
  };

  return (
    <section className="page rd-page rd-library">
      <header className="rd-hero">
        <div>
          <p className="eyebrow">READING ROOM · {items.length} SHORT READS</p>
          <h1 className="rd-hero-title">书房</h1>
          <p className="lede rd-hero-lede">每天读一小段。把词放回句子里，记忆才有落点。</p>
          <div className="rd-hero-stats">
            <span>
              <b>{items.length}</b>篇短文
            </span>
            <span>
              <b>{readCount}</b>篇已读
            </span>
            <span>
              <b>{quizCount}</b>篇已练习
            </span>
          </div>
        </div>
        <label className="rd-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE_STEP);
            }}
            placeholder="搜索标题、中文题名或重点词"
            aria-label="搜索短文"
            autoComplete="off"
          />
        </label>
      </header>

      {next && (
        <a className="rd-continue" href={readHref(next.id)}>
          <div className="rd-continue-copy">
            <p className="eyebrow">{readCount ? "继续阅读" : "从第一篇开始"}</p>
            <strong>{next.title}</strong>
            <span>{next.titleZh}</span>
            <em>
              {topicName(next.topic)} · {readingCefrName(next.cefr)} · {next.ids.length} 个重点词
            </em>
          </div>
          <div className="rd-continue-art" aria-hidden="true">
            <span>{String(next.index + 1).padStart(3, "0")}</span>
            <i />
          </div>
        </a>
      )}

      <div className="rd-filters panel">
        <div className="rd-filter-row">
          <span className="rd-filter-label">难度</span>
          <div className="rd-chip-row" role="group" aria-label="难度">
            <button
              type="button"
              className={`chip-btn ${cefr === "all" ? "is-on" : ""}`}
              aria-pressed={cefr === "all"}
              onClick={() => {
                setCefr("all");
                setLimit(PAGE_STEP);
              }}
            >
              全部
            </button>
            {["A1", "A2", "B1", "B2", "C1", "C2"].map((label, value) => (
              <button
                key={label}
                type="button"
                className={`chip-btn ${cefr === String(value) ? "is-on" : ""}`}
                aria-pressed={cefr === String(value)}
                onClick={() => {
                  setCefr(String(value));
                  setLimit(PAGE_STEP);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="rd-filter-row">
          <span className="rd-filter-label">话题</span>
          <div className="rd-chip-row rd-topic-chips" role="group" aria-label="话题">
            <button
              type="button"
              className={`chip-btn ${topic === "all" ? "is-on" : ""}`}
              aria-pressed={topic === "all"}
              onClick={() => {
                setTopic("all");
                setLimit(PAGE_STEP);
              }}
            >
              全部话题
            </button>
            {topicNames.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`chip-btn ${topic === key ? "is-on" : ""}`}
                aria-pressed={topic === key}
                onClick={() => {
                  setTopic(key);
                  setLimit(PAGE_STEP);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            className="rd-topic-select"
            aria-label="话题"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value || "all");
              setLimit(PAGE_STEP);
            }}
          >
            <option value="all">全部话题</option>
            {topicNames.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="rd-filter-row">
          <span className="rd-filter-label">状态</span>
          <div className="rd-chip-row" role="group" aria-label="状态">
            {(
              [
                ["all", "全部"],
                ["unread", "未读"],
                ["read", "已读"],
                ["quizzed", "已练习"],
              ] as [StatusFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`chip-btn ${status === key ? "is-on" : ""}`}
                aria-pressed={status === key}
                onClick={() => {
                  setStatus(key);
                  setLimit(PAGE_STEP);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="rd-result-row">
          <span className="rd-result-count">{filtered.length} 篇短文</span>
          {hasFilters && (
            <button type="button" className="rd-clear" onClick={clearFilters}>
              清除筛选
            </button>
          )}
        </div>
      </div>

      <div className="rd-grid">
        {shown.map((item) => {
          const read = Boolean(progress.read[item.id]);
          const quiz = progress.quizzes[item.id];
          return (
            <a key={item.id} className={`rd-tile ${read ? "is-read" : ""}`} href={readHref(item.id)}>
              <div className="rd-tile-top">
                <span className="rd-number">NO. {String(item.index + 1).padStart(3, "0")}</span>
                <span className="rd-tile-state">
                  {read ? "已读" : quiz ? `最佳 ${quiz.best}/${quiz.total}` : ""}
                </span>
              </div>
              <h2>{item.title}</h2>
              <p className="rd-tile-zh">{item.titleZh}</p>
              <div className="rd-tile-meta">
                <span>{topicName(item.topic)}</span>
                <span>{readingCefrName(item.cefr)}</span>
                <span>{item.ids.length} 个重点词</span>
              </div>
              <div className="rd-tile-words">
                {item.ids.slice(0, 4).map((id) => (
                  <span key={id} className="rd-mini-word">
                    {wordName(id)}
                  </span>
                ))}
                {item.ids.length > 4 && <span className="rd-mini-more">+{item.ids.length - 4}</span>}
              </div>
            </a>
          );
        })}
        {filtered.length === 0 && (
          <div className="rd-empty">
            <BookOpen size={24} aria-hidden="true" />
            <strong>没有匹配的短文</strong>
            <p>换一个关键词，或清除筛选后再看。</p>
            <button type="button" className="btn btn-ghost" onClick={clearFilters}>
              清除筛选
            </button>
          </div>
        )}
        {shown.length < filtered.length && (
          <div className="rd-more">
            <button type="button" className="btn btn-ghost" onClick={() => setLimit((l) => l + PAGE_STEP)}>
              再看 {Math.min(PAGE_STEP, filtered.length - shown.length)} 篇
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
