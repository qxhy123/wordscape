// 语法索引：本册标准专题（6 大支柱）总览、单个细标签的课文列表、单个专题的课文列表。
import { ArrowLeft, ArrowRight, Layers, Map as MapIcon, Shuffle } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { BookId } from "../atlas/types";
import { lessonLabel, loadCourseIndex, type CatalogEntry, type CourseIndex } from "../course/data";
import { bookFull, booksOf, langOf, taxonomyOf, type Lang } from "../grammar/shared";
import type { Taxonomy } from "../grammar/taxonomy";
import { LoadError, Loading } from "../grammar/ui";
import { href, type Route } from "../lib/router";
import "../styles/grammar.css";

type GrammarRoute = Extract<Route, { page: "grammar" }>;

export function GrammarPage({ route }: { route: GrammarRoute }) {
  const [index, setIndex] = useState<CourseIndex | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    setIndex(null);
    setError(null);
    loadCourseIndex(route.book).then(
      (d) => live && setIndex(d),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [route.book]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.book, route.tag, route.topic]);

  if (error) return <LoadError error={error} />;
  if (!index) return <Loading text="正在载入本册语法索引…" />;
  const lang = langOf(route.book);
  const tax = taxonomyOf(lang);
  const unit = lang === "ja" ? "个单元" : route.book === 1 ? "组" : "课";
  const props = { book: route.book, lang, tax, catalog: index.catalog, unit };
  return (
    <div className="page gr-page">
      <BookSwitch book={route.book} lang={lang} />
      {route.tag ? (
        <TagView {...props} tag={route.tag} />
      ) : route.topic ? (
        <TopicView {...props} topicId={route.topic} />
      ) : (
        <Overview {...props} title={index.book.title} />
      )}
    </div>
  );
}

interface ViewProps {
  book: BookId;
  lang: Lang;
  tax: Taxonomy;
  catalog: CatalogEntry[];
  unit: string;
}

function BookSwitch({ book, lang }: { book: BookId; lang: Lang }) {
  return (
    <nav className="segmented gr-book-switch" aria-label="切换册别">
      {booksOf(lang).map((b) => (
        <a key={b} href={href({ page: "grammar", book: b })} className={b === book ? "is-on" : ""}>
          {bookFull(b)}
        </a>
      ))}
    </nav>
  );
}

function LessonLink({ book, lang, l, tag, topic, hits }: { book: BookId; lang: Lang; l: CatalogEntry; tag?: string; topic?: string; hits?: string[] }) {
  return (
    <a className="gr-lesson" href={href({ page: "read", book, lesson: l.id, tag, topic })}>
      <span className="gr-lesson-no">{lessonLabel(lang, l)}</span>
      <span className="gr-lesson-title" lang={lang}>
        {l.title}
      </span>
      {hits?.length ? <span className="gr-lesson-hits">{hits.slice(0, 4).join(" / ")}</span> : null}
      <ArrowRight size={15} className="gr-lesson-go" />
    </a>
  );
}

/** 折叠区：展开后才渲染内容（全部原始标签可达上千个）。 */
function Fold({ summary, children }: { summary: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="gr-card gr-fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{summary}</summary>
      {open && <div className="gr-tags">{children()}</div>}
    </details>
  );
}

function TagChip({ book, tag, count, unit }: { book: BookId; tag: string; count: number; unit: string }) {
  return (
    <a className="gr-tag" href={href({ page: "grammar", book, tag })}>
      {tag} <small>· {count}{unit}</small>
    </a>
  );
}

function TagView({ book, lang, tax, catalog, unit, tag }: ViewProps & { tag: string }) {
  const lessons = catalog.filter((l) => l.grammarTags?.includes(tag));
  const parents = tax.classifyTag(tag).map((id) => tax.byId(id)).filter((t) => t !== null);
  return (
    <>
      <a className="link gr-back" href={href({ page: "grammar", book })}>
        <ArrowLeft size={14} /> 返回全部语法索引
      </a>
      <header className="page-head">
        <p className="eyebrow">语法知识点 · {bookFull(book)}</p>
        <h1 className="gr-title">{tag}</h1>
        {parents.length > 0 && (
          <div className="gr-parents">
            <span className="muted">所属标准专题：</span>
            {parents.map((t) => (
              <a key={t.id} className="gr-tag gr-tag-topic" href={href({ page: "grammar", book, topic: t.id })}>
                {t.label}
              </a>
            ))}
          </div>
        )}
        <p className="lede">点击课文仅查看涉及本知识点的句子，也可回到该课完整上下文。（共 {lessons.length} {unit}）</p>
      </header>
      <section className="gr-card gr-lessons">
        {lessons.length ? lessons.map((l) => <LessonLink key={l.id} book={book} lang={lang} l={l} tag={tag} />) : <p className="muted">目录中没有这个知识点。</p>}
      </section>
    </>
  );
}

function TopicView({ book, lang, tax, catalog, unit, topicId }: ViewProps & { topicId: string }) {
  const topic = tax.byId(topicId);
  const { matched, subTags } = useMemo(() => {
    const matched: { l: CatalogEntry; hits: string[] }[] = [];
    const subTags = new Map<string, number>();
    for (const l of catalog) {
      const hits = (l.grammarTags || []).filter((t) => tax.classifyTag(t).includes(topicId));
      if (!hits.length) continue;
      matched.push({ l, hits });
      for (const t of hits) subTags.set(t, (subTags.get(t) || 0) + 1);
    }
    return { matched, subTags };
  }, [catalog, tax, topicId]);
  const back = (
    <a className="link gr-back" href={href({ page: "grammar", book })}>
      <ArrowLeft size={14} /> 返回标准语法专题索引
    </a>
  );
  if (!topic)
    return (
      <>
        {back}
        <div className="nce-empty">
          <h3>未找到该语法专题</h3>
        </div>
      </>
    );
  const chips = [...subTags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
  return (
    <>
      <div className="gr-backs">
        {back}
        <a className="link" href={href({ page: "grammar-map", lang })}>
          <MapIcon size={14} /> {lang === "ja" ? "跨六册阶梯对照" : "跨四册阶梯对照"}
        </a>
      </div>
      <header className="page-head">
        <p className="eyebrow">{topic.pillarTitle}</p>
        <h1 className="gr-title">{topic.label}</h1>
        <p className="lede">
          本册共 <strong>{matched.length}</strong> {unit}涉及此专题（聚合 {subTags.size} 个细分标签）。点击任意课文即可只看该课属于此专题的句子。
        </p>
      </header>
      {chips.length > 0 && (
        <Fold summary={`查看本专题下聚合的细分标签（${subTags.size} 个）`}>
          {() => chips.map(([t, c]) => <TagChip key={t} book={book} tag={t} count={c} unit={unit} />)}
        </Fold>
      )}
      <section className="gr-card gr-lessons">
        {matched.length ? (
          matched.map(({ l, hits }) => <LessonLink key={l.id} book={book} lang={lang} l={l} topic={topicId} hits={hits} />)
        ) : (
          <p className="muted">本册暂无归入此专题的课文。</p>
        )}
      </section>
    </>
  );
}

function Overview({ book, lang, tax, catalog, unit, title }: ViewProps & { title: string }) {
  const { tags, topicLessons, topicSubtags } = useMemo(() => {
    const tags = new Map<string, number>();
    const topicLessons = new Map<string, number>();
    const topicSubtags = new Map<string, Set<string>>();
    for (const l of catalog) {
      const seen = new Set<string>();
      for (const t of l.grammarTags || []) {
        tags.set(t, (tags.get(t) || 0) + 1);
        for (const tid of tax.classifyTag(t)) {
          let s = topicSubtags.get(tid);
          if (!s) topicSubtags.set(tid, (s = new Set()));
          s.add(t);
          if (!seen.has(tid)) {
            seen.add(tid);
            topicLessons.set(tid, (topicLessons.get(tid) || 0) + 1);
          }
        }
      }
    }
    return { tags, topicLessons, topicSubtags };
  }, [catalog, tax]);
  const multi = [...tags.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]);
  const all = [...tags.keys()].sort((a, b) => a.localeCompare(b, "zh"));
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">语法索引 · {title}</p>
        <h1 className="gr-title">6 大体系 · {tax.TOPICS.length} 个标准专题</h1>
        <p className="lede">
          已将本册 <strong>{tags.size}</strong> 个细粒度语法标签按 6 大体系自动归并为标准专题，方便按板块集中刷真句。
        </p>
        <div className="gr-actions">
          <a className="btn btn-ghost" href={href({ page: "grammar-map", lang })}>
            <MapIcon size={16} /> {lang === "ja" ? "跨六册语法阶梯地图" : "跨四册语法阶梯地图"}
          </a>
          {lang === "en" && (
            <a className="btn btn-ghost" href={href({ page: "irregular" })}>
              <Shuffle size={16} /> 不规则动词汇总
            </a>
          )}
        </div>
      </header>
      {lang === "en" && (
        <a className="gr-card gr-irreg-banner" href={href({ page: "irregular" })}>
          <div>
            <h2>不规则动词专项汇总（三态变化 × 真实课文例句）</h2>
            <p className="muted">按 AAA / AAB / ABA / ABB / ABC 五类变化规律整理本册与跨四册实际出现的不规则动词过去式/过去分词，支持三态遮盖自测与原句直达。</p>
          </div>
          <ArrowRight size={18} />
        </a>
      )}
      {tax.PILLARS.map((p) => {
        const topics = p.topics.filter((t) => topicLessons.get(t.id));
        if (!topics.length) return null;
        return (
          <section key={p.id} className="gr-pillar">
            <h2 className="gr-pillar-title">
              <Layers size={16} /> {p.title}
            </h2>
            <div className="gr-topic-grid">
              {topics.map((t) => (
                <a key={t.id} className="gr-topic" href={href({ page: "grammar", book, topic: t.id })}>
                  <strong>{t.label}</strong>
                  <span>
                    {topicLessons.get(t.id)} {unit} · 聚合 {topicSubtags.get(t.id)?.size ?? 0} 个细分点
                  </span>
                </a>
              ))}
            </div>
          </section>
        );
      })}
      {lang === "en" && (
        <Fold summary={`展开本册高频原始细分标签（出现 ≥2 ${unit}，共 ${multi.length} 个）`}>
          {() => multi.map(([t, c]) => <TagChip key={t} book={book} tag={t} count={c} unit={unit} />)}
        </Fold>
      )}
      <Fold summary={`查看全部原始标签（${lang === "en" ? "含单课特有标签，" : ""}共 ${all.length} 个）`}>
        {() => all.map((t) => <TagChip key={t} book={book} tag={t} count={tags.get(t) ?? 0} unit={unit} />)}
      </Fold>
    </>
  );
}
