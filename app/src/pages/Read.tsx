// 逐句精读器：原站课文页（按段通读 + 逐句拆解）的 React 版本。
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { lessonLabel, loadCourseIndex, loadCourseLesson, loadPublic, type CourseIndex, type CourseLesson } from "../course/data";
import { readerState, updateReaderState, useReaderState } from "../course/readerState";
import { href, type Route } from "../lib/router";
import { ALL_ROLES } from "../lib/syntaxFocus";
import { ReaderContext, type ReaderCtx } from "../reader/context";
import { BlindBanner, LessonVocab, ReadExtrasProvider, SentenceAudioBar, useBlindListening } from "../reader/extras";
import { ReadBrief } from "../reader/ReadBrief";
import { ReadHeader } from "../reader/ReadHeader";
import { loadJpRoles, type JpRoles } from "../reader/jpRoles";
import { JpWordPopover, loadJpVocab, type JpVocab } from "../reader/jpWords";
import { buildIrregularLookup, type IrregLookup } from "../reader/roleMap";
import { SyntaxLegend } from "../reader/SyntaxLegend";
import type { LessonBrief, ReaderLesson, RoleId } from "../reader/types";
import { Workspace, type SelectOpts } from "../reader/Workspace";
import { taxonomyEn } from "../grammar/taxonomyEn";
import { taxonomyJa } from "../grammar/taxonomyJa";
import "../styles/read.css";
import "../styles/read-card.css";
import "../styles/compact-read.css";

type ReadRoute = Extract<Route, { page: "read" }>;

const COMPACT_READ_Q = "(max-width: 759px)";
function useCompactRead() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(COMPACT_READ_Q);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(COMPACT_READ_Q).matches,
    () => false,
  );
}

let irregCache: Promise<IrregLookup> | null = null;
const loadIrregLookup = () =>
  (irregCache ||= loadPublic<{ dict: Record<string, unknown[]> }>("irregular-dict").then((d) => buildIrregularLookup(d.dict)));

export function ReadPage({ route }: { route: ReadRoute }) {
  const [data, setData] = useState<{ key: string; index: CourseIndex; course: CourseLesson } | null>(null);
  const [error, setError] = useState("");
  const key = `${route.book}/${route.lesson}`;

  useEffect(() => {
    let alive = true;
    setError("");
    Promise.all([loadCourseIndex(route.book), loadCourseLesson(route.book, route.lesson)])
      .then(([index, course]) => alive && setData({ key, index, course }))
      .catch((e: Error) => alive && setError(e.message || "课文载入失败"));
    return () => {
      alive = false;
    };
  }, [route.book, route.lesson, key]);

  if (error) {
    return (
      <div className="page rd-page">
        <p className="rd-error">{error}</p>
        <a className="btn btn-ghost" href={href({ page: "books", book: route.book })}>返回书架</a>
      </div>
    );
  }
  if (!data || data.key !== key) {
    return (
      <div className="page rd-page">
        <p className="rd-muted" role="status">正在载入…</p>
      </div>
    );
  }
  return <ReadLesson key={key} route={route} index={data.index} course={data.course} />;
}

function ReadLesson({ route, index, course }: { route: ReadRoute; index: CourseIndex; course: CourseLesson }) {
  const book = index.book;
  const lang = book.lang;
  const lesson = course.lesson as unknown as ReaderLesson;
  const rs = useReaderState();
  const syntaxOn = rs.syntaxColor !== false;
  const irregOn = lang === "en" && rs.irregularColor !== false;
  const compact = useCompactRead();
  const [focus, setFocus] = useState<readonly RoleId[]>(ALL_ROLES);
  const [lookup, setLookup] = useState<IrregLookup | null>(null);
  const [hideAnalysis, setHideAnalysis] = useState(false);
  const [jpVocab, setJpVocab] = useState<JpVocab | null>(null);
  const [jpRoles, setJpRoles] = useState<JpRoles | null>(null);

  useEffect(() => {
    if (lang !== "ja") return;
    let alive = true;
    // 词表缺失时句卡照常显示，只是没有点词查义
    loadJpVocab(book.key, lesson.id).then((v) => alive && setJpVocab(v)).catch(() => undefined);
    // 成分数据缺失时只是不着色
    loadJpRoles(route.book).then((r) => alive && setJpRoles(r)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [lang, book.key, lesson.id, route.book]);

  useEffect(() => {
    if (!irregOn || lookup) return;
    let alive = true;
    loadIrregLookup().then((l) => alive && setLookup(l)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [irregOn, lookup]);
  useEffect(() => {
    if (!syntaxOn) setFocus(ALL_ROLES);
  }, [syntaxOn]);

  const sentences = useMemo(() => lesson.paragraphs.flatMap((p) => p.sentences), [lesson]);
  const tag = route.tag;
  const topicId = route.topic;
  const taxonomy = lang === "ja" ? taxonomyJa : taxonomyEn;
  const topic = topicId ? taxonomy.byId(topicId) : null;
  const matchSet = useMemo(() => {
    if (!tag && !topicId) return null;
    return new Set(
      sentences
        .filter((s) => {
          const tags = s.grammarTags || [];
          return (!tag || tags.includes(tag)) && (!topicId || taxonomy.topicsForTags(tags).includes(topicId));
        })
        .map((s) => s.id),
    );
  }, [sentences, tag, topicId, taxonomy]);
  const navOrder = useMemo(() => (matchSet ? sentences.filter((s) => matchSet.has(s.id)).map((s) => s.id) : sentences.map((s) => s.id)), [sentences, matchSet]);

  const initialId = useMemo(() => {
    const ids = sentences.map((s) => s.id);
    if (route.s && ids.includes(route.s)) return route.s;
    if (route.p) {
      const p = lesson.paragraphs.find((x) => x.id === route.p);
      if (p?.sentences[0]) return p.sentences[0].id;
    }
    const last = (readerState().lastSentence as Record<string, Record<string, string>> | undefined)?.[book.key]?.[lesson.id];
    if (!matchSet && last && ids.includes(last)) return last;
    return navOrder[0] || ids[0] || "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [selectedId, setSelectedId] = useState(initialId);
  const [scrollReq, setScrollReq] = useState<{ id: string; opts: SelectOpts; n: number } | null>(() =>
    route.s || route.p ? { id: initialId, opts: { scrollSource: true }, n: 0 } : null,
  );
  const nRef = useRef(1);

  // 深链 ?s=…&view=…&note=… 随路由变化而跟进
  useEffect(() => {
    const target = route.s || (route.p ? lesson.paragraphs.find((x) => x.id === route.p)?.sentences[0]?.id : "");
    if (target && sentences.some((s) => s.id === target)) {
      setSelectedId(target);
      setScrollReq({ id: target, opts: { scrollSource: true, scrollAnalysis: !route.view && !route.note }, n: nRef.current++ });
    }
  }, [route.s, route.p, route.view, route.note, sentences, lesson]);

  const select = useCallback((id: string, opts: SelectOpts = {}) => {
    setSelectedId(id);
    if (id && (opts.scrollSource || opts.scrollAnalysis)) setScrollReq({ id, opts, n: nRef.current++ });
  }, []);
  const onAudioSentence = useCallback(
    (id: string) => select(id, { scrollSource: true, smooth: true }),
    [select],
  );

  useEffect(() => {
    if (!selectedId) return;
    updateReaderState((s) => {
      const all = ((s.lastSentence as Record<string, Record<string, string>>) ||= {});
      const m = (all[book.key] ||= {});
      if (m[lesson.id] === selectedId) return;
      m[lesson.id] = selectedId;
      const keys = Object.keys(m);
      for (const old of keys.slice(0, Math.max(0, keys.length - 100))) delete m[old];
    });
  }, [selectedId, book.key, lesson.id]);

  useEffect(() => {
    document.title = `${lesson.title} · ${book.title} · 言洲`;
    // 与原站 recordLastLesson 相同：学习总览据此显示「继续上次」
    const last = {
      lessonId: lesson.id,
      label: lessonLabel(lang, { number: lesson.number, lessonNumbers: lesson.lessonNumbers, label: lesson.label ?? undefined }),
      title: lesson.title || "",
      at: Date.now(),
    };
    updateReaderState((s) => {
      if (lang === "ja") s.lastJp = { bookId: book.key, ...last };
      else s.lastNce = { book: Number(book.key), ...last };
    });
  }, [lesson, book, lang]);

  const ctx: ReaderCtx = useMemo(
    () => ({ bookId: route.book, book, index, lesson, lang, syntaxOn, irregOn, focus, lookup, jpVocab, jpRoles }),
    [route.book, book, index, lesson, lang, syntaxOn, irregOn, focus, lookup, jpVocab, jpRoles],
  );
  const deep = useMemo(
    () => (route.s && (route.view || route.note) ? { sid: route.s, link: { view: route.view, note: route.note } } : null),
    [route.s, route.view, route.note],
  );
  const catIdx = index.catalog.findIndex((c) => c.id === lesson.id);
  const prev = catIdx > 0 ? index.catalog[catIdx - 1] : undefined;
  const next = catIdx >= 0 ? index.catalog[catIdx + 1] : undefined;
  const brief = index.briefs[lesson.id] as LessonBrief | undefined;
  const showLegend = syntaxOn || irregOn;

  return (
    <ReaderContext.Provider value={ctx}>
      <ReadExtrasProvider
        book={book}
        index={index}
        lesson={course.lesson}
        timeline={course.timeline}
        activeSentenceId={selectedId}
        onActiveSentence={onAudioSentence}
      >
        <BlindRoot>
          <ReadHeader sentenceCount={sentences.length} hideAnalysis={hideAnalysis} compact={compact} onToggleAnalysis={() => setHideAnalysis((v) => !v)} />
          <BlindBanner />
          {lang === "ja" && <JpWordPopover />}
          {matchSet && tag && (
            <p className="rd-filter-banner">
              当前知识点：{tag}（{matchSet.size} {lang === "ja" ? "处" : "句"}） ·{" "}
              <a href={href({ page: "grammar", book: route.book, tag })}>该知识点的全部课文</a> ·{" "}
              <a href={href({ page: "read", book: route.book, lesson: lesson.id })}>回到完整课文</a>
            </p>
          )}
          {matchSet && topicId && (
            <p className="rd-filter-banner">
              当前标准语法专题：<strong>{topic?.label || topicId}</strong>（本课命中 {matchSet.size} {lang === "ja" ? "处" : "句"}） ·{" "}
              <a href={href({ page: "grammar", book: route.book, topic: topicId })}>
                {lang === "ja" ? "返回专题全部单元" : "返回专题全部课文"}
              </a>{" "}
              · <a href={href({ page: "read", book: route.book, lesson: lesson.id })}>回到完整课文</a>
            </p>
          )}
          <SentenceAudioBar />
          {compact ? (
            <div className="rd-extras">
              {!matchSet && <ReadBrief brief={brief} />}
              <LessonVocab />
              {!hideAnalysis && showLegend && (
                <details className="rd-legend-fold">
                  <summary>句法图例</summary>
                  <SyntaxLegend onFocus={setFocus} />
                </details>
              )}
            </div>
          ) : (
            <>
              <div className="rd-extras">
                {!matchSet && <ReadBrief brief={brief} />}
                <LessonVocab />
              </div>
              {!hideAnalysis && <SyntaxLegend onFocus={setFocus} />}
            </>
          )}
          <Workspace
            sentences={sentences}
            navOrder={navOrder}
            matchSet={matchSet}
            selectedId={selectedId}
            scrollReq={scrollReq}
            select={select}
            deep={deep}
            hideAnalysis={hideAnalysis}
          />
          <nav className="rd-lesson-nav" aria-label="相邻课文">
            {prev ? (
              <a className="rd-nav-card" href={href({ page: "read", book: route.book, lesson: prev.id })}>
                <ArrowLeft size={16} />
                <span>
                  <small>上一课 · {lessonLabel(lang, prev)}</small>
                  <b lang={lang}>{prev.title}</b>
                </span>
              </a>
            ) : (
              <span />
            )}
            {next ? (
              <a className="rd-nav-card is-next" href={href({ page: "read", book: route.book, lesson: next.id })}>
                <span>
                  <small>下一课 · {lessonLabel(lang, next)}</small>
                  <b lang={lang}>{next.title}</b>
                </span>
                <ArrowRight size={16} />
              </a>
            ) : (
              <span />
            )}
          </nav>
        </BlindRoot>
      </ReadExtrasProvider>
    </ReaderContext.Provider>
  );
}

function BlindRoot({ children }: { children: React.ReactNode }) {
  const { blind } = useBlindListening();
  return <div className={`page rd-page${blind ? " rd-blind" : ""}`}>{children}</div>;
}
