// 跨册语法阶梯地图：新概念四册 / 标日六册按标准专题纵向对照，同一语法点从入门到高阶的真实例句。
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { BookId } from "../atlas/types";
import { loadPrivate } from "../course/data";
import { bookLadderTitle, bookTiny, booksOf, rowBook, searchName, taxonomyOf, type Lang, type SearchIndex, type SearchRow } from "../grammar/shared";
import type { Taxonomy, Topic } from "../grammar/taxonomy";
import { LoadError, Loading } from "../grammar/ui";
import { href, type Route } from "../lib/router";
import "../styles/grammar.css";

interface Hit {
  row: SearchRow;
  book: BookId;
  hitTags: string[];
}
interface Bucket {
  topic: Topic;
  rows: Hit[];
  byBook: Map<BookId, number>;
  subTags: Map<string, number>;
}

function buildBuckets(lang: Lang, idx: SearchIndex, tax: Taxonomy) {
  const buckets = new Map<string, Bucket>(tax.TOPICS.map((t) => [t.id, { topic: t, rows: [], byBook: new Map(), subTags: new Map() }]));
  const tagToTopics = idx.tags.map((t) => tax.classifyTag(t));
  for (const row of idx.items) {
    const book = rowBook(lang, row[0]);
    const topicHits = new Map<string, string[]>();
    for (const ti of row[5])
      for (const tid of tagToTopics[ti]) {
        let list = topicHits.get(tid);
        if (!list) topicHits.set(tid, (list = []));
        list.push(idx.tags[ti]);
      }
    for (const [tid, hitTags] of topicHits) {
      const b = buckets.get(tid);
      if (!b) continue;
      b.rows.push({ row, book, hitTags });
      b.byBook.set(book, (b.byBook.get(book) || 0) + 1);
      for (const t of hitTags) b.subTags.set(t, (b.subTags.get(t) || 0) + 1);
    }
  }
  for (const b of buckets.values()) b.rows.sort((a, c) => a.book - c.book);
  return buckets;
}

const COPY = {
  en: { title: "跨四册语法阶梯地图", span: "新概念一至四册", range: "从第一册入门到第四册长难句的进阶用法", order: "按第一册 → 第四册难度阶梯排列", all: "全部四册", filter: "快速筛选 33 个语法专题（如：被动、完成、倒装、使役）…", inner: "在当前专题内筛选英文、中文或细标签…", cta: "按一至四册阶梯查看", unit: "体系" },
  ja: { title: "标日跨六册语法阶梯地图", span: "标日六册", range: "从初级上到高级下的进阶演变", order: "按初级上 → 高级下难度阶梯排列", all: "全部六册", filter: "快速筛选 30 个日语语法专题（如：敬语、被动、使役、授受、助词）…", inner: "在当前专题内筛选日文、中文或细标签…", cta: "按初上→高下阶梯查看", unit: "支柱" },
} as const;

export function GrammarMapPage({ route }: { route: Extract<Route, { page: "grammar-map" }> }) {
  const lang = route.lang;
  const [idx, setIdx] = useState<SearchIndex | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [topicId, setTopicId] = useState("");
  useEffect(() => {
    let live = true;
    setIdx(null);
    setError(null);
    setTopicId("");
    loadPrivate<SearchIndex>(searchName(lang)).then(
      (d) => live && setIdx(d),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [lang]);
  const tax = taxonomyOf(lang);
  const buckets = useMemo(() => (idx ? buildBuckets(lang, idx, tax) : null), [idx, lang, tax]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [topicId]);

  if (error) return <LoadError error={error} />;
  if (!idx || !buckets) return <Loading text={`正在整理${COPY[lang].span}语法专题…`} />;
  const bucket = topicId ? buckets.get(topicId) : undefined;
  return (
    <div className="page gr-page">
      <nav className="segmented gr-book-switch" aria-label="切换语种">
        <a href={href({ page: "grammar-map", lang: "en" })} className={lang === "en" ? "is-on" : ""}>
          新概念英语 · 四册
        </a>
        <a href={href({ page: "grammar-map", lang: "ja" })} className={lang === "ja" ? "is-on" : ""}>
          标准日本语 · 六册
        </a>
      </nav>
      {bucket ? (
        <TopicDetail key={bucket.topic.id} lang={lang} idx={idx} tax={tax} bucket={bucket} onBack={() => setTopicId("")} />
      ) : (
        <Overview lang={lang} idx={idx} tax={tax} buckets={buckets} onOpen={setTopicId} />
      )}
    </div>
  );
}

function Overview({ lang, idx, tax, buckets, onOpen }: { lang: Lang; idx: SearchIndex; tax: Taxonomy; buckets: Map<string, Bucket>; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState("");
  const c = COPY[lang];
  const books = booksOf(lang);
  const tf = filter.trim().toLowerCase();
  const sections = tax.PILLARS.map((p) => {
    const cards = p.topics.filter((t) => {
      const b = buckets.get(t.id);
      if (!b?.rows.length) return false;
      return !tf || `${t.label} ${p.title} ${[...b.subTags.keys()].slice(0, 20).join(" ")}`.toLowerCase().includes(tf);
    });
    return { p, cards };
  }).filter((s) => s.cards.length);
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Grammar ladder</p>
        <h1 className="gr-title">{c.title}</h1>
        <p className="lede">
          与书内「语法索引」完全同源：将{c.span}的 <strong>{idx.tags.length.toLocaleString("en-US")}</strong> 个细粒度标签归并为{" "}
          <strong>
            6 大{c.unit} · {tax.TOPICS.length} 个标准专题
          </strong>
          ，纵向对照同一语法点{c.range}。
        </p>
      </header>
      <div className="gr-card gr-toolbar">
        <div className="gr-pills">
          {tax.PILLARS.map((p) => (
            <button key={p.id} type="button" className="chip-btn" onClick={() => document.getElementById(`gmap-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              {p.title}
            </button>
          ))}
        </div>
        <label className="gr-search">
          <Search size={15} />
          <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={c.filter} />
        </label>
      </div>
      {sections.length ? (
        sections.map(({ p, cards }) => (
          <section key={p.id} className="gr-pillar" id={`gmap-${p.id}`}>
            <h2 className="gr-pillar-title">{p.title}</h2>
            <div className="gr-map-grid">
              {cards.map((t) => {
                const b = buckets.get(t.id)!;
                const max = Math.max(1, ...books.map((bk) => b.byBook.get(bk) || 0));
                return (
                  <article key={t.id} className="gr-map-card">
                    <button type="button" className="gr-map-card-head" onClick={() => onOpen(t.id)}>
                      <h3>{t.label}</h3>
                      <p className="muted">
                        共 <strong>{b.rows.length}</strong> 句 · 聚合 {b.subTags.size} 个细分标签
                      </p>
                    </button>
                    <div className="gr-ladder" style={{ gridTemplateColumns: `repeat(${books.length}, 1fr)` }}>
                      {books.map((bk) => {
                        const n = b.byBook.get(bk) || 0;
                        return (
                          <a key={bk} className="gr-ladder-cell" href={href({ page: "grammar", book: bk, topic: t.id })} title={`在${bookTiny(bk)}内按课查看 ${n} 句`}>
                            <span className="gr-ladder-bar">
                              <i style={{ height: `${n ? Math.max(14, Math.round((n / max) * 100)) : 0}%` }} />
                            </span>
                            <small>{bookTiny(bk)}</small>
                            <b>{n}</b>
                          </a>
                        );
                      })}
                    </div>
                    <button type="button" className="link gr-map-cta" onClick={() => onOpen(t.id)}>
                      {c.cta} <ArrowRight size={14} />
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      ) : (
        <p className="muted">没有匹配的语法专题，换个关键词试试。</p>
      )}
    </>
  );
}

function TopicDetail({ lang, idx, tax, bucket, onBack }: { lang: Lang; idx: SearchIndex; tax: Taxonomy; bucket: Bucket; onBack: () => void }) {
  const [book, setBook] = useState<BookId | 0>(0);
  const [sub, setSub] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(40);
  const c = COPY[lang];
  const books = booksOf(lang);
  const topSub = [...bucket.subTags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16);
  const ql = q.trim().toLowerCase();
  const filtered = bucket.rows.filter(
    (h) => (!book || h.book === book) && (!sub || h.hitTags.includes(sub)) && (!ql || `${h.row[3]} ${h.row[4]} ${h.hitTags.join(" ")}`.toLowerCase().includes(ql)),
  );
  const shown = filtered.slice(0, limit);
  const remaining = filtered.length - shown.length;
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setLimit(40);
  };
  return (
    <>
      <button type="button" className="link gr-back" onClick={onBack}>
        <ArrowLeft size={14} /> 返回 6 大{c.unit} · {tax.TOPICS.length} 个标准专题
      </button>
      <header className="page-head">
        <p className="eyebrow">{bucket.topic.pillarTitle}</p>
        <h1 className="gr-title">{bucket.topic.label}</h1>
        <p className="lede">
          跨{lang === "ja" ? "六" : "四"}册共 <strong>{bucket.rows.length}</strong> 句 · 聚合 {bucket.subTags.size} 个细分标签（{c.order}）
        </p>
      </header>
      <div className="gr-card gr-toolbar gr-toolbar-col">
        <div className="gr-toolbar-row">
          <div className="gr-pills" role="group" aria-label="按册别阶梯筛选">
            <button type="button" className={`chip-btn${!book ? " is-on" : ""}`} onClick={() => reset(setBook)(0)}>
              {c.all}（{bucket.rows.length}）
            </button>
            {books.map((bk) => (
              <button key={bk} type="button" className={`chip-btn${book === bk ? " is-on" : ""}`} onClick={() => reset(setBook)(bk)}>
                {bookTiny(bk)}（{bucket.byBook.get(bk) || 0}）
              </button>
            ))}
          </div>
          <label className="gr-search">
            <Search size={15} />
            <input type="search" value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder={c.inner} />
          </label>
        </div>
        {topSub.length > 1 && (
          <div className="gr-subtags" role="group" aria-label="按细分子类筛选">
            <span className="muted">细分筛选：</span>
            <button type="button" className={`gr-tag${!sub ? " is-on" : ""}`} onClick={() => reset(setSub)("")}>
              全部细分
            </button>
            {topSub.map(([t, n]) => (
              <button key={t} type="button" className={`gr-tag${sub === t ? " is-on" : ""}`} onClick={() => reset(setSub)(t)}>
                {t} <small>· {n}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="muted gr-count">
        当前匹配 <strong>{filtered.length}</strong> 句（显示前 {shown.length} 句）：
      </p>
      {shown.length ? (
        shown.map((h, i) => {
          const [, lid, sid, text, zh] = h.row;
          const title = idx.lessons[`${h.row[0]}|${lid}`] || "";
          const divider = !book && (i === 0 || shown[i - 1].book !== h.book);
          return (
            <div key={`${h.book}|${sid}`}>
              {divider && (
                <h2 className="gr-divider">
                  {bookLadderTitle(h.book)} <span className="muted">· 本专题共 {bucket.byBook.get(h.book)} 句</span>
                  <a className="link" href={href({ page: "grammar", book: h.book, topic: bucket.topic.id })}>
                    在{bookTiny(h.book)}内按课查看 <ArrowRight size={13} />
                  </a>
                </h2>
              )}
              <article className="gr-card gr-sent">
                <div className="gr-sent-head">
                  <span className="muted">
                    <strong>
                      {lang === "ja" ? "标日" : ""}
                      {bookTiny(h.book)} · {lid}
                    </strong>
                    {title ? ` · ${title}` : ""} · {sid}
                  </span>
                  <a className="link" href={href({ page: "read", book: h.book, lesson: lid, s: sid })}>
                    去原句精讲 <ArrowRight size={13} />
                  </a>
                </div>
                <p className="gr-sent-text" lang={lang}>
                  {text}
                </p>
                <p className="gr-sent-zh">{zh}</p>
                <div className="gr-sent-tags">
                  {h.hitTags.slice(0, 6).map((t, j) => (
                    <a key={`${t}-${j}`} href={href({ page: "grammar", book: h.book, tag: t })}>
                      {t}
                    </a>
                  ))}
                </div>
              </article>
            </div>
          );
        })
      ) : (
        <p className="muted">没有符合筛选条件的例句。</p>
      )}
      {remaining > 0 && (
        <button type="button" className="btn btn-ghost gr-more" onClick={() => setLimit(limit + 40)}>
          再加载 {Math.min(40, remaining)} 句（剩余 {remaining}）
        </button>
      )}
    </>
  );
}
