import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Eye,
  EyeOff,
  FileText,
  Footprints,
  Headphones,
  HelpCircle,
  Lightbulb,
  Loader2,
  Mic,
  Palette,
  Pause,
  PenLine,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  ScrollText,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { prefetch, useAtlas, useLesson } from "../atlas/context";
import type { Atlas, Entry, LessonLine, LessonUnit, WordRef } from "../atlas/types";
import { diffSpelling, type ExpectedToken, type TypedToken } from "../lib/diff";
import { LessonReport } from "../course/LessonReport";
import { useCourseProgress } from "../course/progress";
import { loadCourseIndex, loadCourseLesson, type CourseIndex, type CourseLesson } from "../course/data";
import { useLessonAudio } from "../lib/classroomAudio";
import type { LoopMode } from "../lib/lessonAudio";
import { VolumeControl } from "../ui/VolumeControl";
import { PlayerPanel } from "../reader/extras/PlayerPanel";
import { ReadExtrasProvider, useAudioSnapshot, useOptionalExtras, useReadExtras } from "../reader/extras/context";
import { ALL_ROLES, toggleRole } from "../lib/syntaxFocus";
import { roleSpans, useLessonRoles } from "../reader/lessonRoles";
import { JP_ROLE_LABELS, ROLE_ORDER, ROLE_LABELS, type RoleId, type SentenceRoles } from "../reader/types";
import { go, href, openWord, type Route } from "../lib/router";
import { recordDictation } from "../review/dictation";
import { cue } from "../lib/sound";
import { accepts } from "../lib/spelling";
import { clean } from "../lib/typing";
import { buildSession } from "../store/session";
import { isLearning, isMastered } from "../store/srs";
import {
  getLessonProgress,
  isKnown,
  recordLessonDictation,
  store,
  toggleBookmark,
  toggleKnown,
  touchLesson,
  useStore,
} from "../store/store";
import { Illustration } from "../ui/Illustration";
import { MarkdownView } from "../ui/MarkdownView";
import { Speak } from "../ui/Speak";
import { toast } from "../ui/Toast";
import { lookupWordInAtlas } from "../lib/wordTokens";
import { lineSenses, LineSensesContext, useBookSenseTags } from "../ui/lineSenses";
import { InteractiveSentence } from "../ui/WordLookup";
import "../styles/nce.css";
import "../styles/lesson-player.css";
import "../styles/shadow-entry.css";

type LessonTab = "read" | "vocab" | "notes" | "dictation";
type ViewMode = "both" | "en" | "zh";

const NO_HIGHLIGHT = "\u0000";
// 与精读播放器 / audioPrefs 的语速档位保持一致。
const DOCK_RATES = [0.6, 0.8, 1, 1.2, 1.5] as const;

const LOOP_LABELS: Record<LoopMode, string> = { off: "顺序", line: "单句", lesson: "全课" };
const LOOP_OPTIONS: { mode: LoopMode; label: string; hint: string }[] = [
  { mode: "off", label: "顺序播放", hint: "播完一句接着下一句" },
  { mode: "line", label: "单句循环", hint: "反复播放当前这一句" },
  { mode: "lesson", label: "全课循环", hint: "播完最后一句从头再来" },
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

function readHashSid(): string | null {
  if (typeof window === "undefined") return null;
  const query = window.location.hash.split("?")[1];
  return query ? new URLSearchParams(query).get("sid") : null;
}

/** 听写深链的句号（`?sid=`）不经 router 解析，直接读取 hash 并跟随 hashchange。 */
function useHashSid(): string | null {
  const [sid, setSid] = useState<string | null>(readHashSid);
  useEffect(() => {
    const sync = () => setSid(readHashSid());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return sid;
}

/* ---------- Sentence renderer with optional lesson-vocab underline highlight ---------- */

interface HighlightPart {
  text: string;
  isVocab: boolean;
}

function splitVocabHighlight(
  text: string,
  atlas: Pick<Atlas, "byWord">,
  vocabIds: Set<string>,
): HighlightPart[] {
  if (!vocabIds.size) return [{ text, isVocab: false }];
  const tokens = text.split(/([A-Za-z]+(?:-[A-Za-z]+)*)/g);
  const parts: HighlightPart[] = [];
  let buffer = "";

  const flush = () => {
    if (buffer) {
      parts.push({ text: buffer, isVocab: false });
      buffer = "";
    }
  };

  for (const tok of tokens) {
    if (!tok) continue;
    if (/^[A-Za-z]/.test(tok)) {
      const hit = lookupWordInAtlas(atlas, tok);
      if (hit && vocabIds.has(hit.id)) {
        flush();
        parts.push({ text: tok, isVocab: true });
        continue;
      }
    }
    buffer += tok;
  }
  flush();
  return parts;
}

/** `offset`: where `text` starts inside the lesson sentence (for its sense tags). */
function renderVocabText(
  text: string,
  atlas: Pick<Atlas, "byWord">,
  vocabIds: Set<string>,
  highlightVocab: boolean,
  offset: number,
) {
  if (!highlightVocab) {
    return /[A-Za-z]/.test(text) ? (
      <InteractiveSentence text={text} word={NO_HIGHLIGHT} entryId="" offset={offset} />
    ) : (
      text
    );
  }
  let at = offset;
  return splitVocabHighlight(text, atlas, vocabIds).map((part, idx) => {
    const start = at;
    at += part.text.length;
    return part.isVocab ? (
      <span key={idx} className="nce-vocab-hit" title="本课核心词 · 点击查词">
        <InteractiveSentence text={part.text} word={NO_HIGHLIGHT} entryId="" offset={start} />
      </span>
    ) : /[A-Za-z]/.test(part.text) ? (
      <Fragment key={idx}>
        <InteractiveSentence text={part.text} word={NO_HIGHLIGHT} entryId="" offset={start} />
      </Fragment>
    ) : (
      <Fragment key={idx}>{part.text}</Fragment>
    );
  });
}

function LessonSentenceText({
  text,
  isJa,
  vocabIds,
  highlightVocab,
  roles,
  syntaxFocus,
}: {
  text: string;
  isJa: boolean;
  vocabIds: Set<string>;
  highlightVocab: boolean;
  /** 每个字符的成分；未开启着色或分析未就绪时为空。 */
  roles: SentenceRoles | undefined;
  syntaxFocus: readonly RoleId[];
}) {
  const atlas = useAtlas();
  const spans = useMemo(() => (roles ? roleSpans(text, roles) : null), [text, roles]);
  // 点词查义只有英语词库
  const words = (part: string, start: number) =>
    isJa ? part : renderVocabText(part, atlas, vocabIds, highlightVocab, start);

  if (!spans) return <>{words(text, 0)}</>;

  const labels = isJa ? JP_ROLE_LABELS : ROLE_LABELS;
  let at = 0;
  return (
    <>
      {spans.map((span, idx) => {
        const start = at;
        at += span.text.length;
        if (!span.role) {
          return <Fragment key={idx}>{words(span.text, start)}</Fragment>;
        }
        const dimmed = syntaxFocus.length > 0 && !syntaxFocus.includes(span.role);
        return (
          <span
            key={idx}
            className={`nce-syn nce-syn-${span.role}${dimmed ? " is-dim" : ""}`}
            data-role={span.role}
            title={labels[span.role]}
          >
            {words(span.text, start)}
          </span>
        );
      })}
    </>
  );
}

/* ---------- Dictation word-level + character-level diff ---------- */

interface WordDiffToken {
  word: string;
  kind: "same" | "wrong" | "extra" | "missing";
}

interface DictationEval {
  typedWords: WordDiffToken[];
  expectedWords: WordDiffToken[];
  charDiff: { typed: TypedToken[]; expected: ExpectedToken[] };
  matched: number;
  total: number;
  accuracy: number;
}

function stripPunct(w: string): string {
  return clean(w)
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "")
    .replace(/^'+|'+$/g, "");
}

function wordsEquivalent(typed: string, expected: string): boolean {
  const a = stripPunct(typed);
  const b = stripPunct(expected);
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (a === b) return true;
  return accepts(a, b);
}

function evaluateDictation(typedRaw: string, expectedRaw: string): DictationEval {
  const a = typedRaw.trim().split(/\s+/).filter(Boolean);
  const b = expectedRaw.trim().split(/\s+/).filter(Boolean);
  const m = a.length;
  const n = b.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = wordsEquivalent(a[i], b[j])
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const anchors: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (wordsEquivalent(a[i], b[j])) {
      anchors.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  const typedWords: WordDiffToken[] = [];
  const expectedWords: WordDiffToken[] = [];

  const emitGap = (aStart: number, aEnd: number, bStart: number, bEnd: number) => {
    const aLen = aEnd - aStart;
    const bLen = bEnd - bStart;
    const subs = Math.min(aLen, bLen);
    for (let k = 0; k < aLen; k++) {
      typedWords.push({ word: a[aStart + k], kind: k < subs ? "wrong" : "extra" });
    }
    for (let k = 0; k < bLen; k++) {
      expectedWords.push({ word: b[bStart + k], kind: "missing" });
    }
  };

  let prevA = -1;
  let prevB = -1;
  for (const [ai, bi] of anchors) {
    emitGap(prevA + 1, ai, prevB + 1, bi);
    typedWords.push({ word: a[ai], kind: "same" });
    expectedWords.push({ word: b[bi], kind: "same" });
    prevA = ai;
    prevB = bi;
  }
  emitGap(prevA + 1, m, prevB + 1, n);

  const matched = anchors.length;
  const total = Math.max(1, n);
  const extraPenalty = Math.max(0, m - n) * 0.25;
  const accuracy = Math.max(0, Math.min(100, Math.round(((matched - extraPenalty) / total) * 100)));

  return {
    typedWords,
    expectedWords,
    charDiff: diffSpelling(typedRaw, expectedRaw),
    matched,
    total: n,
    accuracy,
  };
}

/* ---------- Fallback Notes Card when markdown notes are absent ---------- */

function CuratedFallbackNotes({
  lesson,
  entries,
  loadingEntries,
}: {
  lesson: LessonUnit;
  entries: Entry[];
  loadingEntries: boolean;
}) {
  const senseTags = useBookSenseTags(lesson.book);
  const isJa = lesson.lang === "ja";
  const entriesWithNotes = useMemo(
    () => entries.filter((e) => e.tip || e.col.length > 0 || e.senses.length > 0),
    [entries],
  );

  return (
    <div className="nce-notes-fallback">
      <div className="nce-notes-fallback-head">
        <span className="chip">智能提炼精讲</span>
        <p className="muted">
          本课暂无独立手写笔记，以下已为你自动汇总本课听前思考题、核心词汇搭配与用法辨析。
        </p>
      </div>

      {lesson.questionEn && (
        <section className="nce-notes-block">
          <h4>听前核心问题 · Listening Focus</h4>
          <p className="nce-notes-q-en" lang={isJa ? "ja" : "en"}>
            <InteractiveSentence text={lesson.questionEn} word={NO_HIGHLIGHT} entryId="" />
          </p>
          {lesson.questionZh && <p className="nce-notes-q-zh">{lesson.questionZh}</p>}
        </section>
      )}

      <section className="nce-notes-block">
        <h4>核心词汇用法与固定搭配</h4>
        {loadingEntries && !entriesWithNotes.length ? (
          <p className="muted">正在整理本课词条用法…</p>
        ) : entriesWithNotes.length === 0 ? (
          <p className="muted">
            {isJa
              ? "本课暂无关联词条用法卡片，可在精读区逐句听读并查看语法分析。"
              : "本课暂无关联词条用法卡片，可直接在精读区点击任意英文单词查看词典释义。"}
          </p>
        ) : (
          <div className="nce-notes-entry-list">
            {entriesWithNotes.map((entry) => (
              <article key={entry.id} className="nce-notes-entry">
                <div className="nce-notes-entry-head">
                  <button
                    type="button"
                    className="nce-notes-entry-word"
                    lang="en"
                    onClick={() => openWord(entry.id)}
                  >
                    {entry.w}
                  </button>
                  {entry.uk && <span className="ipa muted">{entry.uk}</span>}
                  {entry.senses[0] && (
                    <span className="nce-notes-entry-zh">
                      {entry.senses[0].pos ? `${entry.senses[0].pos} ` : ""}
                      {entry.senses[0].zh}
                    </span>
                  )}
                </div>
                {entry.tip && (
                  <p className="nce-notes-entry-tip">
                    <Lightbulb size={14} />
                    <span>{entry.tip}</span>
                  </p>
                )}
                {entry.col.length > 0 && (
                  <div className="nce-notes-cols">
                    {entry.col.slice(0, 6).map((c, idx) => (
                      <span key={idx} className="nce-notes-col-pill" lang="en">
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {lesson.lines.length > 0 && (
        <section className="nce-notes-block">
          <h4>课文重点句型摘录</h4>
          <ul className="nce-notes-key-lines">
            {lesson.lines.slice(0, 3).map((line, i) => (
              <li key={i}>
                <div lang={isJa ? "ja" : "en"}>
                  <LineSensesContext.Provider value={lineSenses(senseTags, line.sid)}>
                    <InteractiveSentence text={line.en} word={NO_HIGHLIGHT} entryId="" />
                  </LineSensesContext.Provider>
                </div>
                {line.zh && <div className="muted">{line.zh}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ---------- Listening entries (only rendered inside a ReadExtrasProvider) ---------- */

export function LessonListeningPanel() {
  const { engine, book, lesson } = useReadExtras();
  const snap = useAudioSnapshot();
  const total = engine.sentences.length;
  const idx = snap.currentId ? engine.positionOf(snap.currentId) : -1;
  const status = snap.playing
    ? idx >= 0
      ? `正在播放 · 第 ${idx + 1}/${total} 句`
      : "正在播放"
    : snap.currentId || snap.canResume
      ? idx >= 0
        ? `已暂停 · 第 ${idx + 1}/${total} 句`
        : "已暂停 · 可继续听读"
      : `共 ${total} 句 · 整课连读 / A-B 循环 / 留白跟读`;
  return (
    <section className="nce-listen-bar" aria-label="沉浸听力">
      <div className="nce-listen-copy">
        <span className="nce-listen-kicker">
          <Headphones size={14} aria-hidden="true" /> 沉浸听力
        </span>
        <h2 className="nce-listen-title">专业听力播放器</h2>
        <p className="nce-listen-status">{status}</p>
      </div>
      <div className="nce-listen-actions">
        <PlayerPanel />
        <a className="btn btn-ghost nce-shadow-link" href={href({ page: "shadow", book: book.id, lesson: lesson.id, s: snap.currentId ?? undefined })} title="影子跟读当前句">
          <Footprints size={16} aria-hidden="true" />
          <span>影子跟读</span>
        </a>
        <a className="btn btn-primary nce-listen-link" href={href({ page: "listen", book: book.id, lesson: lesson.id })}>
          <Headphones size={16} aria-hidden="true" />
          <span>进入沉浸听力</span>
          <ArrowRight size={15} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}

export function LessonListeningBar() {
  const extras = useOptionalExtras();
  if (!extras) return null;
  return <LessonListeningPanel />;
}

export function LessonDockPlayer() {
  const extras = useOptionalExtras();
  if (!extras) return null;
  return (
    <div className="nce-dock-player">
      <PlayerPanel />
    </div>
  );
}

/* ---------- Main Lesson Classroom Page ---------- */

type CourseLoad =
  | { key: string; status: "loading" }
  | { key: string; status: "ready"; index: CourseIndex; course: CourseLesson }
  | { key: string; status: "missing" };

export function LessonPage({ route }: { route: Extract<Route, { page: "lesson" }> }) {
  const { lesson, error } = useLesson(route.id);
  const [course, setCourse] = useState<CourseLoad | null>(null);
  const bookId = lesson?.book;
  // 课堂编号（如 b3-01）与课程文件课号（如 L01）不同，课程数据一律按 lesson.lessonId 载入。
  const mappedId = lesson?.lessonId;
  const courseKey = bookId !== undefined && mappedId ? `${bookId}/${mappedId}` : "";

  useEffect(() => {
    if (bookId === undefined || !mappedId) return;
    const key = `${bookId}/${mappedId}`;
    let alive = true;
    setCourse((prev) => (prev && prev.key === key && prev.status === "ready" ? prev : { key, status: "loading" }));
    Promise.all([loadCourseIndex(bookId), loadCourseLesson(bookId, mappedId)])
      .then(([index, loaded]) => {
        if (alive) setCourse({ key, status: "ready", index, course: loaded });
      })
      .catch(() => {
        if (alive) setCourse({ key, status: "missing" });
      });
    return () => {
      alive = false;
    };
  }, [bookId, mappedId]);

  if (error) {
    const missingPack = error.startsWith("LESSON_PACK_MISSING:");
    return (
      <div className="page nce-lesson-page">
        <div className="nce-empty">
          <BookOpen size={32} />
          <h3>{missingPack ? "未检测到新概念课文资源包" : "课文加载失败"}</h3>
          <p className="muted">
            {missingPack
              ? "公开开源仓库不包含受版权保护的《新概念英语》正文与录音。你可以前往「我的 → 外置资源源」配置自己的 Cloudflare R2 / 静态资源地址，或先学习词光 7,298 词与《现代版走遍美国》口语剧场。"
              : error}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
            {missingPack && (
              <a href={href({ page: "me" })} className="btn btn-primary">
                配置外置资源源 (R2)
              </a>
            )}
            <a href={href({ page: "spoken" })} className={missingPack ? "btn btn-ghost" : "btn btn-primary"}>
              {missingPack ? "去口语剧场" : "返回教材目录"}
            </a>
            {missingPack && (
              <a href={href({ page: "books" })} className="btn btn-ghost">
                返回教材目录
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="page nce-lesson-page">
        <div className="nce-empty">
          <Loader2 size={28} className="nce-spin" />
          <p className="muted">正在打开课文教室…</p>
        </div>
      </div>
    );
  }

  const coursePending = Boolean(mappedId) && (!course || course.key !== courseKey || course.status === "loading");
  if (coursePending) {
    return (
      <div className="page nce-lesson-page">
        <div className="nce-empty">
          <Loader2 size={28} className="nce-spin" />
          <p className="muted">正在准备课堂听力…</p>
        </div>
      </div>
    );
  }

  const mapped = course && courseKey && course.key === courseKey && course.status === "ready" ? course : null;
  if (mapped) {
    return (
      <ReadExtrasProvider
        key={courseKey}
        book={mapped.index.book}
        index={mapped.index}
        lesson={mapped.course.lesson}
        surface="lesson"
      >
        <LessonClassroom route={route} lesson={lesson} />
      </ReadExtrasProvider>
    );
  }

  // 课程数据缺失时保留旧课堂回退；无 Provider 时不渲染播放器入口。
  return <LessonClassroom route={route} lesson={lesson} />;
}

function LessonClassroom({ route, lesson }: { route: Extract<Route, { page: "lesson" }>; lesson: LessonUnit }) {
  const atlas = useAtlas();
  const senseTags = useBookSenseTags(lesson?.book);
  const sensesByLine = useMemo(
    () => (senseTags && lesson ? lesson.lines.map((l) => lineSenses(senseTags, l.sid)) : null),
    [senseTags, lesson],
  );
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const hashSid = useHashSid();

  const tab: LessonTab = route.tab ?? "read";
  const viewMode: ViewMode = settings.lessonView ?? "both";
  const { progress: courseProgress, toggle: toggleDone } = useCourseProgress();
  const lessonProg = lesson ? getLessonProgress(progress, lesson.id) : undefined;
  const isDone = lesson ? getLessonProgress(courseProgress, lesson.id)?.status === "done" : false;

  // Read mode controls
  const [reportOpen, setReportOpen] = useState(false);
  const closeReport = useCallback(() => setReportOpen(false), []);
  const [highlightVocab, setHighlightVocab] = useState(true);
  const [autoFollow, setAutoFollow] = useState(true);
  const [showQuestionZh, setShowQuestionZh] = useState(false);
  const [revealedLines, setRevealedLines] = useState<Record<number, boolean>>({});
  const [rateMenuOpen, setRateMenuOpen] = useState(false);
  const [loopMenuOpen, setLoopMenuOpen] = useState(false);
  const [syntaxFocus, setSyntaxFocus] = useState<readonly RoleId[]>(ALL_ROLES);
  const { syntaxColor } = settings;
  const lessonRoles = useLessonRoles(lesson, syntaxColor);

  // Full entries cache for fallback grammar notes
  const [vocabEntries, setVocabEntries] = useState<Entry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);

  // Dictation state
  const [dictIdx, setDictIdx] = useState(0);
  const [dictInput, setDictInput] = useState("");
  const [dictShowZh, setDictShowZh] = useState(false);
  const [dictShowCharDiff, setDictShowCharDiff] = useState(false);
  const [dictResults, setDictResults] = useState<Record<number, { typed: string; eval: DictationEval }>>({});
  const dictInputRef = useRef<HTMLTextAreaElement | null>(null);
  const dictLessonRef = useRef<string | undefined>(lesson?.id);

  const lineElsRef = useRef<Record<number, HTMLDivElement | null>>({});
  const rateMenuRef = useRef<HTMLDivElement | null>(null);
  const loopMenuRef = useRef<HTMLDivElement | null>(null);

  // Audio callbacks
  const lessonIdRef = useRef<string | undefined>(lesson?.id);
  lessonIdRef.current = lesson?.id;

  const handleLineChange = useCallback((idx: number) => {
    const id = lessonIdRef.current;
    if (!id || idx < 0) return;
    touchLesson(id, { lineIdx: idx });
  }, []);

  const handleComplete = useCallback(() => {
    const id = lessonIdRef.current;
    if (!id) return;
    const cur = getLessonProgress(store.get().progress, id);
    touchLesson(id, { listenCount: (cur?.listenCount ?? 0) + 1 });
  }, []);

  const audio = useLessonAudio(lesson, {
    initialRate: settings.lessonRate || 1,
    accent: settings.accent,
    onLineChange: handleLineChange,
    onComplete: handleComplete,
  });

  // Mark lesson touched when entering a lesson
  useEffect(() => {
    if (!lesson) return;
    touchLesson(lesson.id);
    setShowQuestionZh(false);
    setSyntaxFocus(ALL_ROLES);
    setRevealedLines({});
    setDictIdx(0);
    setDictInput("");
    setDictShowZh(false);
    setDictShowCharDiff(false);
    setDictResults({});
    setReportOpen(false);
  }, [lesson?.id]);

  // Auto-scroll active line into view in continuous read mode (never yank scroll while looping/playing a single sentence)
  useEffect(() => {
    if (
      tab !== "read" ||
      !autoFollow ||
      !audio.playing ||
      audio.activeLineIdx < 0 ||
      audio.loopMode === "line" ||
      audio.singleLineIdx !== null
    ) {
      return;
    }
    const el = lineElsRef.current[audio.activeLineIdx];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const inView = rect.top >= 76 && rect.bottom <= window.innerHeight - 96;
    if (!inView) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [tab, autoFollow, audio.playing, audio.activeLineIdx, audio.loopMode, audio.singleLineIdx]);

  // Prefetch full Entry objects for vocab / fallback notes
  useEffect(() => {
    if (!lesson || !lesson.vocab.length) {
      setVocabEntries([]);
      return;
    }
    if (tab !== "notes" && tab !== "vocab") return;
    if (tab === "notes" && (lesson.notes ?? "").trim().length > 0) return;

    let live = true;
    setLoadingEntries(true);
    prefetch(atlas, lesson.vocab).then((list) => {
      if (!live) return;
      setVocabEntries(list.filter((x): x is Entry => !!x));
      setLoadingEntries(false);
    });
    return () => {
      live = false;
    };
  }, [atlas, lesson, tab]);

  // Close dock menus on outside click or Escape
  useEffect(() => {
    if (!rateMenuOpen && !loopMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (rateMenuOpen && !rateMenuRef.current?.contains(e.target as Node)) setRateMenuOpen(false);
      if (loopMenuOpen && !loopMenuRef.current?.contains(e.target as Node)) setLoopMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setRateMenuOpen(false);
        setLoopMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [rateMenuOpen, loopMenuOpen]);

  // Keyboard shortcuts when not typing in an input
  useEffect(() => {
    if (!lesson) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      // 弹窗 / 气泡面板（播放器、学习报告、查词、音量等）打开时不触发背景快捷键。
      if (document.querySelector('[role="dialog"], .sheet-root')) return;
      if ((e.key === " " || e.code === "Space") && (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) return;
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        audio.togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        audio.prevLine();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        audio.nextLine();
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        audio.playLine(Math.max(0, audio.activeLineIdx));
      } else if (e.key === "l" || e.key === "L") {
        e.preventDefault();
        audio.setLoopMode(audio.loopMode === "line" ? "off" : "line");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lesson, audio]);

  const book = lesson ? atlas.booksById.get(lesson.book) : undefined;
  const isJa = lesson?.lang === "ja";
  const textLang = isJa ? "ja" : "en";
  // 逐句深度解析、造句练习与整课工坊都按原阅读器课号（L05）定位。
  const lessonId = lesson?.lessonId;
  const reportLessonId = lesson?.lessonId || lesson?.id;
  const bookUnits = useMemo(
    () => (lesson ? (atlas.unitsByBook.get(lesson.book) ?? []) : []),
    [atlas.unitsByBook, lesson],
  );
  const { prevUnit, nextUnit } = useMemo(() => {
    if (!lesson) return { prevUnit: undefined, nextUnit: undefined };
    const idx = bookUnits.findIndex((u) => u.id === lesson.id);
    return {
      prevUnit: idx > 0 ? bookUnits[idx - 1] : undefined,
      nextUnit: idx >= 0 && idx < bookUnits.length - 1 ? bookUnits[idx + 1] : undefined,
    };
  }, [bookUnits, lesson]);

  const vocabIdSet = useMemo(() => new Set(lesson?.vocab ?? []), [lesson?.vocab]);

  const vocabRefs = useMemo<WordRef[]>(() => {
    if (!lesson) return [];
    const out: WordRef[] = [];
    for (const id of lesson.vocab) {
      const ref = atlas.byId.get(id);
      if (ref) out.push(ref);
    }
    return out;
  }, [atlas.byId, lesson]);

  const vocabStats = useMemo(() => {
    let mastered = 0;
    let learning = 0;
    let unseen = 0;
    for (const ref of vocabRefs) {
      const c = progress.cards[ref.id];
      if (isKnown(progress, ref.id) || isMastered(c)) mastered++;
      else if (isLearning(c)) learning++;
      else unseen++;
    }
    return { mastered, learning, unseen };
  }, [vocabRefs, progress]);

  const setTab = (next: LessonTab) => {
    if (!lesson) return;
    if (settings.sfx) void cue("tap");
    go({ page: "lesson", id: lesson.id, tab: next === "read" ? undefined : next }, null, true);
  };

  const handleToggleDone = () => {
    if (!lesson) return;
    const now = toggleDone(lesson);
    if (now) {
      if (settings.sfx) void cue("complete");
      if (reportLessonId) setReportOpen(true);
      else toast(`已完成 ${lesson.lessonLabel}「${lesson.titleEn}」`, "ok");
    } else {
      if (settings.sfx) void cue("tap");
      setReportOpen(false);
      toast("已取消本课完成标记", "info");
    }
  };

  const handleRateChange = (r: number) => {
    audio.setRate(r);
    store.settings({ lessonRate: r });
    setRateMenuOpen(false);
  };

  const handleLaunchFsrs = () => {
    if (!lesson || !vocabRefs.length) return;
    const ids = vocabRefs.map((v) => v.id);
    const session = buildSession(atlas, progress, settings, { ids });
    if (!session.steps.length) {
      toast("本课词汇均已掌握，暂无待复习词条", "info");
      return;
    }
    store.progress((p) => ({ ...p, session }));
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  /* ---------- Dictation helpers ---------- */
  const dictLines: LessonLine[] = lesson?.lines ?? [];
  const safeDictIdx = dictLines.length ? Math.min(dictIdx, dictLines.length - 1) : 0;
  const currentDictLine = dictLines[safeDictIdx];
  const currentDictResult = dictResults[safeDictIdx];

  // 从复习中心或分享链接进入时，定位到 `?sid=` 指定的听写句。
  useEffect(() => {
    const sameLesson = dictLessonRef.current === lesson?.id;
    dictLessonRef.current = lesson?.id;
    const sid = readHashSid();
    if (!sid) return;
    const idx = dictLines.findIndex((line) => line.sid === sid);
    if (idx < 0) return;
    setDictIdx(idx);
    setDictInput(sameLesson ? dictResults[idx]?.typed ?? "" : "");
    setDictShowCharDiff(false);
  }, [hashSid, lesson?.id, route.tab]);

  const playDictSentence = useCallback(
    (idx: number) => {
      audio.playLine(idx, "once");
    },
    [audio],
  );

  const selectDictSentence = (idx: number) => {
    if (idx < 0 || idx >= dictLines.length) return;
    setDictIdx(idx);
    setDictInput(dictResults[idx]?.typed ?? "");
    setDictShowCharDiff(false);
  };

  const handleDictHint = () => {
    if (!currentDictLine || currentDictResult) return;
    const expectedWords = currentDictLine.en.trim().split(/\s+/).filter(Boolean);
    const typedWords = dictInput.trim().split(/\s+/).filter(Boolean);
    // Find first index where typed doesn't match expected
    let k = 0;
    while (k < typedWords.length && k < expectedWords.length && wordsEquivalent(typedWords[k], expectedWords[k])) {
      k++;
    }
    if (k >= expectedWords.length) {
      toast("已提示全部单词", "info");
      return;
    }
    const nextWords = [...expectedWords.slice(0, k + 1)];
    setDictInput(`${nextWords.join(" ")} `);
    dictInputRef.current?.focus();
    if (settings.sfx) void cue("tap");
  };

  const handleDictSubmit = () => {
    if (!lesson || !currentDictLine) return;
    if (!dictInput.trim()) {
      toast(`请先输入听到的${isJa ? "日语" : "英语"}句子`, "warn");
      dictInputRef.current?.focus();
      return;
    }
    const evalRes = evaluateDictation(dictInput, currentDictLine.en);
    const nextResults = {
      ...dictResults,
      [safeDictIdx]: { typed: dictInput.trim(), eval: evalRes },
    };
    setDictResults(nextResults);

    const attempted = Object.values(nextResults);
    const avgPct = Math.round(attempted.reduce((s, r) => s + r.eval.accuracy, 0) / attempted.length);
    if (currentDictLine.sid) recordDictation(lesson.id, currentDictLine.sid, evalRes.accuracy);
    recordLessonDictation(lesson.id, avgPct);

    if (evalRes.accuracy >= 85) {
      if (settings.sfx) void cue("correct");
    } else {
      if (settings.sfx) void cue("wrong");
    }

    if (attempted.length === dictLines.length) {
      if (settings.sfx) void cue("complete");
      toast(`本课全部 ${dictLines.length} 句听写完成！平均正确率 ${avgPct}%`, "ok");
    }
  };

  const handleDictRetry = () => {
    setDictResults((prev) => {
      const next = { ...prev };
      delete next[safeDictIdx];
      return next;
    });
    setDictInput("");
    setDictShowCharDiff(false);
    dictInputRef.current?.focus();
  };

  const dictSessionStats = useMemo(() => {
    const vals = Object.values(dictResults);
    if (!vals.length) return { count: 0, avg: 0 };
    const avg = Math.round(vals.reduce((sum, r) => sum + r.eval.accuracy, 0) / vals.length);
    return { count: vals.length, avg };
  }, [dictResults]);

  const totalDuration = audio.duration > 0 ? audio.duration : lesson.duration;
  const progressPct = totalDuration > 0 ? Math.min(100, (audio.currentTime / totalDuration) * 100) : 0;

  return (
    <div className="page nce-lesson-page">
      {/* Top Breadcrumb & Prev/Next Bar */}
      <nav className="nce-lesson-nav" aria-label="课文导航">
        <a href={href({ page: "books", book: lesson.book })} className="nce-back-link">
          <ArrowLeft size={16} />
          <span>{book ? book.title : `第${lesson.book}册`}目录</span>
        </a>

        <div className="nce-lesson-step">
          {prevUnit ? (
            <a
              href={href({ page: "lesson", id: prevUnit.id })}
              className="nce-step-btn"
              title={`上一课：${prevUnit.lessonLabel} ${prevUnit.titleEn}`}
            >
              <ChevronLeft size={16} />
              <span>上一课</span>
            </a>
          ) : (
            <span className="nce-step-btn is-disabled" aria-disabled="true">
              <ChevronLeft size={16} />
              <span>上一课</span>
            </span>
          )}
          {nextUnit ? (
            <a
              href={href({ page: "lesson", id: nextUnit.id })}
              className="nce-step-btn"
              title={`下一课：${nextUnit.lessonLabel} ${nextUnit.titleEn}`}
            >
              <span>下一课</span>
              <ChevronRight size={16} />
            </a>
          ) : (
            <span className="nce-step-btn is-disabled" aria-disabled="true">
              <span>下一课</span>
              <ChevronRight size={16} />
            </span>
          )}
        </div>
      </nav>

      {/* Lesson Hero Header */}
      <header className="nce-lesson-header">
        <div className="nce-lesson-head-main">
          <div className="nce-lesson-badges">
            <span className={`chip chip-level nce-cefr-badge tone-${["sage", "sky", "ochre", "terra"][(lesson.book - 1) % 4]}`}>
              {book?.title ?? `第${lesson.book}册`}
            </span>
            <span className="chip">{lesson.lessonLabel}</span>
            {lessonProg && lessonProg.listenCount > 0 && (
              <span className="chip">已听 {lessonProg.listenCount} 遍</span>
            )}
            {lessonProg?.dictationBest !== undefined && (
              <span className="chip chip-status">听写最高 {lessonProg.dictationBest}%</span>
            )}
          </div>

          <h1 className="display nce-lesson-title" lang={textLang}>
            {lesson.titleEn}
          </h1>
          <p className="nce-lesson-zh">{lesson.titleZh}</p>
        </div>

        <div className="nce-lesson-head-actions">
          {lessonId && (
            <>
              <a className="btn btn-ghost" href={href({ page: "read", book: lesson.book, lesson: lessonId })}>
                <ScrollText size={16} />
                <span>逐句深度解析</span>
              </a>
              <a className="btn btn-ghost" href={href({ page: "workshop", book: lesson.book, id: lessonId })}>
                <Sparkles size={16} />
                <span>整课工坊</span>
              </a>
              <a className="btn btn-ghost" href={href({ page: "compose", book: lesson.book, lesson: lessonId })}>
                <PenLine size={16} />
                <span>造句练习</span>
              </a>
            </>
          )}
          <button
            type="button"
            className={`btn ${isDone ? "btn-sage" : "btn-ghost"} nce-done-btn`}
            onClick={handleToggleDone}
            aria-pressed={isDone}
          >
            {isDone ? <CheckCircle2 size={18} /> : <CircleCheck size={18} />}
            <span>{isDone ? "已完成" : "标记完成"}</span>
          </button>
          {isDone && reportLessonId && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setReportOpen(true)}
            >
              <FileText size={16} />
              <span>学习报告</span>
            </button>
          )}
        </div>
      </header>

      {/* Warm-up Listening Question Card */}
      {lesson.questionEn && (
        <section className="nce-warmup-card" aria-label="听前思考题">
          <div className="nce-warmup-top">
            <span className="nce-warmup-label">
              <HelpCircle size={15} /> 听前思考 · Listening Question
            </span>
            {lesson.questionZh && (
              <button
                type="button"
                className="nce-warmup-toggle"
                onClick={() => setShowQuestionZh((v) => !v)}
                aria-expanded={showQuestionZh}
              >
                {showQuestionZh ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showQuestionZh ? "隐藏译文" : "查看译文"}</span>
              </button>
            )}
          </div>
          <p className="nce-warmup-en" lang={textLang}>
            <InteractiveSentence text={lesson.questionEn} word={NO_HIGHLIGHT} entryId="" />
          </p>
          {showQuestionZh && lesson.questionZh && (
            <p className="nce-warmup-zh">{lesson.questionZh}</p>
          )}
        </section>
      )}

      {/* 4 Classroom Mode Tabs */}
      <div className="nce-tabs" role="tablist" aria-label="课堂模式">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "read"}
          className={`nce-tab ${tab === "read" ? "is-on" : ""}`}
          onClick={() => setTab("read")}
        >
          <Headphones size={16} />
          <span>精读点读</span>
          <span className="nce-tab-badge">{lesson.lines.length}</span>
        </button>

        {!isJa && (
        <button
          type="button"
          role="tab"
          aria-selected={tab === "vocab"}
          className={`nce-tab ${tab === "vocab" ? "is-on" : ""}`}
          onClick={() => setTab("vocab")}
        >
          <Sparkles size={16} />
          <span>本课词汇</span>
          <span className="nce-tab-badge">{vocabRefs.length}</span>
        </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={tab === "notes"}
          className={`nce-tab ${tab === "notes" ? "is-on" : ""}`}
          onClick={() => setTab("notes")}
        >
          <FileText size={16} />
          <span>语法精讲</span>
          {lesson.hasNotes && <span className="nce-tab-dot" aria-label="含精讲笔记" />}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "dictation"}
          className={`nce-tab ${tab === "dictation" ? "is-on" : ""}`}
          onClick={() => setTab("dictation")}
        >
          <PenLine size={16} />
          <span>句子听写</span>
          {lessonProg?.dictationBest !== undefined && (
            <span className="nce-tab-badge">{lessonProg.dictationBest}%</span>
          )}
        </button>
      </div>

      {/* TAB 1: 精读点读 */}
      {tab === "read" && (
        <section className="nce-panel" role="tabpanel" aria-label="精读点读">
          <LessonListeningBar />
          <div className="nce-read-toolbar">
            <div className="segmented" role="group" aria-label="双语显示模式">
              {(
                [
                  ["both", isJa ? "中日" : "中英"],
                  ["en", isJa ? "仅日" : "仅英"],
                  ["zh", "仅中"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={viewMode === mode ? "is-on" : ""}
                  onClick={() => store.settings({ lessonView: mode })}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="nce-read-toggles">
              <button
                type="button"
                className={`nce-toggle-pill ${syntaxColor ? "is-on" : ""}`}
                onClick={() => {
                  const next = !syntaxColor;
                  store.settings({ syntaxColor: next });
                  if (!next) setSyntaxFocus(ALL_ROLES);
                  if (settings.sfx) void cue("tap");
                }}
                aria-pressed={syntaxColor}
                title="按主语、谓语、宾语、表语、状语/修饰与连接词着色"
              >
                <Palette size={14} />
                <span>句法着色</span>
              </button>

              <button
                type="button"
                className={`nce-toggle-pill ${highlightVocab ? "is-on" : ""}`}
                onClick={() => setHighlightVocab((v) => !v)}
                aria-pressed={highlightVocab}
              >
                <Wand2 size={14} />
                <span>高亮本课生词</span>
              </button>

              <button
                type="button"
                className={`nce-toggle-pill ${audio.shadowing ? "is-on" : ""}`}
                onClick={() => audio.setShadowing(!audio.shadowing)}
                aria-pressed={audio.shadowing}
                title="每播放完一句自动停顿留白，方便大声跟读"
              >
                <Mic size={14} />
                <span>跟读模式</span>
              </button>

              <button
                type="button"
                className={`nce-toggle-pill ${autoFollow ? "is-on" : ""}`}
                onClick={() => setAutoFollow((v) => !v)}
                aria-pressed={autoFollow}
              >
                <ScrollText size={14} />
                <span>自动跟随</span>
              </button>

              {audio.shadowing && audio.shadowCountdown > 0 && (
                <span className="nce-shadow-pill" role="status" aria-live="polite">
                  <Mic size={13} /> 请跟读 · {audio.shadowCountdown.toFixed(1)}s
                </span>
              )}
            </div>
          </div>

          {syntaxColor && (
            <div className="nce-syntax-legend" role="group" aria-label="句法成分图例（可多选筛选）">
              <button
                type="button"
                className={`nce-syn-chip nce-syn-chip-all ${syntaxFocus.length ? "" : "is-active"}`}
                onClick={() => setSyntaxFocus(ALL_ROLES)}
                aria-pressed={!syntaxFocus.length}
              >
                全部
              </button>
              {ROLE_ORDER.map((role) => {
                const active = syntaxFocus.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    className={`nce-syn-chip nce-syn-chip-${role} ${active ? "is-active" : ""}`}
                    onClick={() => setSyntaxFocus(toggleRole(syntaxFocus, role, ROLE_ORDER.length))}
                    aria-pressed={active}
                  >
                    <span className="nce-syn-dot" aria-hidden="true" />
                    <span>{(isJa ? JP_ROLE_LABELS : ROLE_LABELS)[role]}</span>
                  </button>
                );
              })}
              <span className="nce-syn-legend-tip" role="status">
                {lessonRoles?.failed
                  ? "句子分析读取失败，请检查网络后重新打开本课"
                  : lessonRoles
                    ? "可多选；从句按整体着色，逐层拆解见「本句精讲」"
                    : "正在读取句子分析…"}
              </span>
            </div>
          )}

          <p className="nce-read-hint">
            点击句子播放该句（播完即停，不串句）；点 <Repeat1 size={13} className="nce-inline-ico" aria-hidden="true" /> 开启单句无限复读；底栏播放键可连播全课{isJa ? "" : "；点击英文单词弹出图文速查"}。
          </p>

          <div className={`nce-lines${syntaxColor ? " is-syntax-on" : ""}`}>
            {lesson.lines.map((line, i) => {
              const isActive = audio.activeLineIdx === i;
              const isPlayingLine = isActive && audio.playing;
              const isLoopingLine = audio.loopMode === "line" && audio.loopLineIdx === i;
              const isRevealed = !!revealedLines[i];

              return (
                <div
                  key={i}
                  ref={(el) => {
                    lineElsRef.current[i] = el;
                  }}
                  className={`nce-line ${isActive ? "is-active" : ""} ${isPlayingLine ? "is-playing" : ""} ${isLoopingLine ? "is-looping" : ""}`}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("button, a")) return;
                    audio.playLine(i);
                  }}
                >
                  <div className="nce-line-gutter">
                    <button
                      type="button"
                      className={`nce-line-play ${isPlayingLine ? "is-on" : ""}`}
                      onClick={() => {
                        if (isPlayingLine) audio.togglePlay();
                        else audio.playLine(i);
                      }}
                      aria-label={isPlayingLine ? `暂停第 ${i + 1} 句` : `单句播放第 ${i + 1} 句`}
                      title={isPlayingLine ? "暂停" : isLoopingLine ? "复读本句" : "仅播放本句（播完即停）"}
                    >
                      {isPlayingLine ? (
                        <span className="nce-wave" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                      ) : (
                        <Play size={14} fill="currentColor" />
                      )}
                    </button>
                    <button
                      type="button"
                      className={`nce-line-loop ${isLoopingLine ? "is-on" : ""}`}
                      onClick={() => audio.toggleLineLoop(i)}
                      aria-pressed={isLoopingLine}
                      aria-label={isLoopingLine ? `取消第 ${i + 1} 句复读` : `循环复读第 ${i + 1} 句`}
                      title={isLoopingLine ? "取消单句复读" : "无限复读本句"}
                    >
                      <Repeat1 size={13} />
                    </button>
                    <span className="nce-line-num">{String(i + 1).padStart(2, "0")}</span>
                    <span className="nce-line-time">{formatTime(line.t)}</span>
                  </div>

                  <div className="nce-line-body">
                    {(viewMode === "both" || viewMode === "en" || isRevealed) && (
                      <p className="nce-line-en" lang={textLang}>
                        <LineSensesContext.Provider value={sensesByLine?.[i] ?? null}>
                          <LessonSentenceText
                            text={line.en}
                            isJa={isJa}
                            vocabIds={vocabIdSet}
                            highlightVocab={highlightVocab}
                            roles={line.sid ? lessonRoles?.bySentence.get(line.sid) : undefined}
                            syntaxFocus={syntaxFocus}
                          />
                        </LineSensesContext.Provider>
                        {line.pattern && <span className="chip nce-pattern-chip">句型示范</span>}
                      </p>
                    )}

                    {(viewMode === "both" || viewMode === "zh") && line.zh && (
                      <p className={`nce-line-zh ${viewMode === "zh" ? "is-primary" : ""}`}>
                        {line.zh}
                      </p>
                    )}

                    {viewMode === "en" && line.zh && (
                      <div className="nce-line-reveal-row">
                        {isRevealed ? (
                          <>
                            <p className="nce-line-zh">{line.zh}</p>
                            <button
                              type="button"
                              className="nce-line-eye"
                              onClick={() =>
                                setRevealedLines((prev) => ({ ...prev, [i]: false }))
                              }
                            >
                              <EyeOff size={13} /> 收起译文
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="nce-line-eye"
                            onClick={() =>
                              setRevealedLines((prev) => ({ ...prev, [i]: true }))
                            }
                          >
                            <Eye size={13} /> 显示译文
                          </button>
                        )}
                      </div>
                    )}

                    {viewMode === "zh" && (
                      <div className="nce-line-reveal-row">
                        <button
                          type="button"
                          className="nce-line-eye"
                          onClick={() =>
                            setRevealedLines((prev) => ({ ...prev, [i]: !prev[i] }))
                          }
                        >
                          {isRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                          <span>{isRevealed ? "隐藏原文" : "查看原文"}</span>
                        </button>
                      </div>
                    )}

                    {lessonId && line.sid && (
                      <a className="nce-line-eye" href={href({ page: "read", book: lesson.book, lesson: lessonId, s: line.sid })}>
                        <ScrollText size={13} /> 本句精讲
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 2: 本课词汇 */}
      {tab === "vocab" && (
        <section className="nce-panel" role="tabpanel" aria-label="本课词汇">
          <div className="nce-vocab-head">
            <div>
              <h2 className="nce-panel-title">本课核心词 {vocabRefs.length} 个</h2>
              <div className="nce-vocab-breakdown">
                <span className="is-mastered">已掌握 {vocabStats.mastered}</span>
                <span>·</span>
                <span className="is-learning">学习中 {vocabStats.learning}</span>
                <span>·</span>
                <span className="is-new">未学 {vocabStats.unseen}</span>
              </div>
            </div>

            {vocabRefs.length > 0 && (
              <button
                type="button"
                className="btn btn-terra nce-fsrs-btn"
                onClick={handleLaunchFsrs}
              >
                <Sparkles size={16} />
                <span>开始 FSRS 专项记忆</span>
                <ArrowRight size={16} />
              </button>
            )}
          </div>

          {vocabRefs.length === 0 ? (
            <div className="nce-empty">
              <Sparkles size={28} />
              <h3>本课暂无登记生词</h3>
              <p className="muted">你可以回到精读点读页，点击文中任意单词直接打开词卡并收藏。</p>
            </div>
          ) : (
            <div className="nce-vocab-grid">
              {vocabRefs.map((ref) => {
                const card = progress.cards[ref.id];
                const known = isKnown(progress, ref.id);
                const mastered = known || isMastered(card);
                const learning = !mastered && isLearning(card);
                const bookmarked = progress.bookmarks.includes(ref.id);
                const statusLabel = mastered ? "已掌握" : learning ? "学习中" : "未学";
                const statusTone = mastered ? "done" : learning ? "learning" : "new";

                return (
                  <article
                    key={ref.id}
                    className={`nce-vocab-card is-${statusTone}`}
                    onClick={() => openWord(ref.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openWord(ref.id);
                      }
                    }}
                  >
                    <div className="nce-vocab-thumb">
                      <Illustration
                        src={atlas.img(ref, "thumb")}
                        word={ref.word}
                        topic={ref.topic}
                      />
                    </div>

                    <div className="nce-vocab-info">
                      <div className="nce-vocab-top">
                        <h3 className="nce-vocab-word" lang="en">
                          {ref.word}
                        </h3>
                        <span className={`nce-vocab-pill is-${statusTone}`}>{statusLabel}</span>
                      </div>

                      <div className="nce-vocab-phon">
                        {ref.ipa && <span className="ipa">{ref.ipa}</span>}
                        <div className="nce-vocab-speaks" onClick={(e) => e.stopPropagation()}>
                          <Speak
                            url={atlas.audio(ref, "uk")}
                            text={ref.word}
                            accent="uk"
                            label="英"
                            size="sm"
                          />
                          <Speak
                            url={atlas.audio(ref, "us")}
                            text={ref.word}
                            accent="us"
                            label="美"
                            size="sm"
                          />
                        </div>
                      </div>

                      <p className="nce-vocab-zh">{ref.zh}</p>

                      <div
                        className="nce-vocab-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className={`nce-mini-action ${known ? "is-on" : ""}`}
                          onClick={() => {
                            toggleKnown(ref.id);
                            if (settings.sfx) void cue("tap");
                          }}
                          aria-pressed={known}
                          title={known ? "取消已掌握" : "标记已掌握（不再安排复习）"}
                        >
                          <Check size={13} />
                          <span>{known ? "已熟知" : "标熟"}</span>
                        </button>

                        <button
                          type="button"
                          className={`nce-mini-action ${bookmarked ? "is-saved" : ""}`}
                          onClick={() => {
                            toggleBookmark(ref.id);
                            if (settings.sfx) void cue("tap");
                          }}
                          aria-pressed={bookmarked}
                          title={bookmarked ? "取消收藏" : "加入收藏"}
                        >
                          <Bookmark size={13} fill={bookmarked ? "currentColor" : "none"} />
                          <span>{bookmarked ? "已收藏" : "收藏"}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: 语法精讲 */}
      {tab === "notes" && (
        <section className="nce-panel" role="tabpanel" aria-label="语法精讲">
          <div className="nce-notes-card">
            {(lesson.notes ?? "").trim().length > 0 ? (
              <>
                <div className="nce-notes-head">
                  <div>
                    <span className="eyebrow">语法与表达精讲 · Grammar & Usage</span>
                    <h2 className="nce-panel-title">
                      {lesson.lessonLabel} · {lesson.titleZh || lesson.titleEn}
                    </h2>
                  </div>
                  {!isJa && <span className="chip">点击笔记内英文词可速查</span>}
                </div>
                <MarkdownView source={lesson.notes} interactiveWords />
              </>
            ) : (
              <CuratedFallbackNotes
                lesson={lesson}
                entries={vocabEntries}
                loadingEntries={loadingEntries}
              />
            )}
          </div>
        </section>
      )}

      {/* TAB 4: 句子听写 */}
      {tab === "dictation" && (
        <section className="nce-panel" role="tabpanel" aria-label="句子听写">
          {dictLines.length === 0 || !currentDictLine ? (
            <div className="nce-empty">
              <PenLine size={28} />
              <h3>本课暂无可听写句子</h3>
            </div>
          ) : (
            <div className="nce-dict-wrap">
              {/* Top progress & stats */}
              <div className="nce-dict-top">
                <div className="nce-dict-meta">
                  <span className="nce-dict-counter">
                    第 <b>{safeDictIdx + 1}</b> / {dictLines.length} 句
                  </span>
                  {dictSessionStats.count > 0 && (
                    <span className="chip chip-status">
                      本次已完成 {dictSessionStats.count} 句 · 正确率 {dictSessionStats.avg}%
                    </span>
                  )}
                  {lessonProg?.dictationBest !== undefined && (
                    <span className="chip">历史最高 {lessonProg.dictationBest}%</span>
                  )}
                </div>

                <div className="nce-dict-dots" role="navigation" aria-label="切换听写句子">
                  {dictLines.map((_, idx) => {
                    const res = dictResults[idx];
                    const cls = res
                      ? res.eval.accuracy >= 85
                        ? "is-good"
                        : "is-warn"
                      : "";
                    return (
                      <button
                        key={idx}
                        type="button"
                        className={`nce-dict-dot ${idx === safeDictIdx ? "is-cur" : ""} ${cls}`}
                        onClick={() => selectDictSentence(idx)}
                        title={`第 ${idx + 1} 句${res ? `（${res.eval.accuracy}%）` : ""}`}
                        aria-label={`跳到第 ${idx + 1} 句`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active sentence dictation card */}
              <div className="nce-dict-card">
                <div className="nce-dict-card-head">
                  <button
                    type="button"
                    className="btn btn-primary nce-dict-play"
                    onClick={() => playDictSentence(safeDictIdx)}
                  >
                    <Volume2 size={17} />
                    <span>播放本句</span>
                    <kbd>Tab</kbd>
                  </button>

                  {currentDictLine.zh && (
                    <button
                      type="button"
                      className={`nce-toggle-pill ${dictShowZh ? "is-on" : ""}`}
                      onClick={() => setDictShowZh((v) => !v)}
                    >
                      {dictShowZh ? <EyeOff size={14} /> : <Eye size={14} />}
                      <span>{dictShowZh ? "隐藏中文" : "中文提示"}</span>
                    </button>
                  )}

                  {!currentDictResult && (
                    <button
                      type="button"
                      className="nce-toggle-pill"
                      onClick={handleDictHint}
                      title="依次提示下一个未输入的单词"
                    >
                      <Lightbulb size={14} />
                      <span>提示首词</span>
                    </button>
                  )}
                </div>

                {dictShowZh && currentDictLine.zh && (
                  <p className="nce-dict-zh-hint">{currentDictLine.zh}</p>
                )}

                <label className="nce-dict-label" htmlFor="nce-dict-input">
                  听音频并默写{isJa ? "日语" : "英语"}句子（按 <kbd>Tab</kbd> 或 <kbd>⌘R</kbd> 重听，按 <kbd>Enter</kbd> 提交）
                </label>
                <textarea
                  id="nce-dict-input"
                  ref={dictInputRef}
                  className="nce-dict-textarea"
                  lang={textLang}
                  rows={3}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  placeholder={isJa ? "聞こえた文を入力…" : "Type what you hear…"}
                  value={dictInput}
                  disabled={!!currentDictResult}
                  onChange={(e) => setDictInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Tab" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "r")) {
                      e.preventDefault();
                      playDictSentence(safeDictIdx);
                      return;
                    }
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (currentDictResult) {
                        if (safeDictIdx < dictLines.length - 1) {
                          selectDictSentence(safeDictIdx + 1);
                          playDictSentence(safeDictIdx + 1);
                        }
                      } else {
                        handleDictSubmit();
                      }
                    }
                  }}
                />

                {/* Result Diff View */}
                {currentDictResult && (
                  <div className="nce-dict-result">
                    <div className="nce-dict-score-row">
                      <span
                        className={`nce-dict-score ${
                          currentDictResult.eval.accuracy >= 85 ? "is-good" : "is-warn"
                        }`}
                      >
                        本句正确率 {currentDictResult.eval.accuracy}%
                      </span>
                      <span className="muted">
                        命中 {currentDictResult.eval.matched} / {currentDictResult.eval.total} 词
                      </span>
                      {currentDictResult.eval.accuracy < 100 && (
                        <button
                          type="button"
                          className="nce-line-eye"
                          onClick={() => setDictShowCharDiff((v) => !v)}
                        >
                          {dictShowCharDiff ? "切换按词对比" : "逐字母拼写对比"}
                        </button>
                      )}
                    </div>

                    {!dictShowCharDiff ? (
                      <div className="nce-dict-diff-box">
                        <div className="nce-dict-diff-row">
                          <span className="nce-dict-diff-tag">你的听写</span>
                          <p className="nce-dict-tokens" lang={textLang}>
                            {currentDictResult.eval.typedWords.map((t, idx) => (
                              <span key={idx} className={`nce-tok is-${t.kind}`}>
                                {t.word}
                              </span>
                            ))}
                          </p>
                        </div>
                        <div className="nce-dict-diff-row">
                          <span className="nce-dict-diff-tag">原文对照</span>
                          <p className="nce-dict-tokens" lang={textLang}>
                            {currentDictResult.eval.expectedWords.map((t, idx) => (
                              <span key={idx} className={`nce-tok is-${t.kind}`}>
                                {t.word}
                              </span>
                            ))}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="nce-dict-diff-box">
                        <div className="nce-dict-diff-row">
                          <span className="nce-dict-diff-tag">字母对比</span>
                          <p className="nce-dict-chars" lang={textLang}>
                            {currentDictResult.eval.charDiff.typed.map((t, idx) => (
                              <span key={idx} className={`nce-ch is-${t.kind}`}>
                                {t.ch}
                              </span>
                            ))}
                          </p>
                        </div>
                        <div className="nce-dict-diff-row">
                          <span className="nce-dict-diff-tag">正确原文</span>
                          <p className="nce-dict-chars" lang={textLang}>
                            {currentDictResult.eval.charDiff.expected.map((t, idx) => (
                              <span key={idx} className={`nce-ch is-${t.kind}`}>
                                {t.ch}
                              </span>
                            ))}
                          </p>
                        </div>
                      </div>
                    )}

                    {currentDictLine.zh && (
                      <p className="nce-dict-ans-zh">{currentDictLine.zh}</p>
                    )}
                  </div>
                )}

                {/* Bottom Dictation Actions */}
                <div className="nce-dict-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={safeDictIdx === 0}
                    onClick={() => selectDictSentence(safeDictIdx - 1)}
                  >
                    <ChevronLeft size={16} /> 上一句
                  </button>

                  <div className="nce-dict-actions-right">
                    {currentDictResult ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={handleDictRetry}
                        >
                          <RotateCcw size={15} /> 重写本句
                        </button>
                        {safeDictIdx < dictLines.length - 1 ? (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => {
                              selectDictSentence(safeDictIdx + 1);
                              playDictSentence(safeDictIdx + 1);
                            }}
                          >
                            <span>下一句</span>
                            <ArrowRight size={16} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sage"
                            onClick={() => {
                              toast(
                                `本课听写完成 · 正确率 ${dictSessionStats.avg}%`,
                                "ok",
                              );
                            }}
                          >
                            <CheckCircle2 size={16} />
                            <span>全部完成 ({dictSessionStats.avg}%)</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-terra"
                        onClick={handleDictSubmit}
                      >
                        <Check size={16} />
                        <span>提交核对</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Sticky Bottom Audio Dock (portaled to body so .page entry transform never traps fixed positioning) */}
      {typeof document !== "undefined" &&
        createPortal(
          <aside className="nce-dock nce-lesson-dock" aria-label="课文音频播放器">
        <div className="nce-dock-inner">
          {/* Transport buttons */}
          <div className="nce-dock-transport">
            <button
              type="button"
              className="icon-btn"
              onClick={() => audio.prevLine()}
              aria-label="上一句"
              title="上一句 (←)"
            >
              <SkipBack size={18} />
            </button>

            <button
              type="button"
              className={`nce-dock-play ${audio.playing ? "is-playing" : ""}`}
              onClick={() => audio.togglePlay()}
              aria-label={audio.playing ? "暂停" : "播放"}
              title={audio.playing ? "暂停 (Space)" : "播放 (Space)"}
            >
              {audio.loading ? (
                <Loader2 size={20} className="nce-spin" />
              ) : audio.playing ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" className="nce-play-nudge" />
              )}
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => audio.nextLine()}
              aria-label="下一句"
              title="下一句 (→)"
            >
              <SkipForward size={18} />
            </button>
          </div>

          {/* Scrubber & time */}
          <div className="nce-dock-scrub">
            <div className="nce-dock-meta">
              <span className="nce-dock-time">
                {formatTime(audio.currentTime)} / {formatTime(totalDuration)}
              </span>
              <span className="nce-dock-line-status">
                {audio.shadowing && audio.shadowCountdown > 0 ? (
                  <span className="nce-dock-badge is-shadow">
                    跟读 {audio.shadowCountdown.toFixed(1)}s
                  </span>
                ) : audio.fallbackTts ? (
                  <span className="nce-dock-badge is-tts" title="原声加载受限时自动切换浏览器朗读">
                    语音合成
                  </span>
                ) : audio.loading ? (
                  <span className="nce-dock-badge">缓冲中…</span>
                ) : audio.loopMode === "line" && audio.loopLineIdx !== null ? (
                  <span className="nce-dock-badge is-shadow">
                    复读第 {audio.loopLineIdx + 1} 句
                  </span>
                ) : audio.playing && audio.singleLineIdx !== null ? (
                  <span>
                    单句 {audio.singleLineIdx + 1}/{lesson.lines.length}
                  </span>
                ) : audio.activeLineIdx >= 0 ? (
                  <span>
                    第 {audio.activeLineIdx + 1}/{lesson.lines.length} 句
                  </span>
                ) : (
                  <span>{lesson.lessonLabel}</span>
                )}
              </span>
            </div>

            <div className="nce-scrub-wrap">
              <div className="nce-scrub-track" aria-hidden="true">
                <i style={{ width: `${progressPct}%` }} />
              </div>
              <input
                type="range"
                className="nce-scrub-input"
                min={0}
                max={Math.max(1, totalDuration)}
                step={0.1}
                value={Math.min(totalDuration || 1, audio.currentTime)}
                onChange={(e) => audio.seek(Number(e.target.value))}
                aria-label="音频播放进度"
              />
            </div>
          </div>

          {/* Right controls: Volume, Speed, Loop, Shadowing */}
          <div className="nce-dock-controls">
            <VolumeControl />
            <div className="nce-rate-wrap" ref={rateMenuRef}>
              <button
                type="button"
                className="nce-dock-pill"
                onClick={() => setRateMenuOpen((v) => !v)}
                aria-expanded={rateMenuOpen}
                aria-haspopup="menu"
                title="调整语速"
              >
                {audio.rate.toFixed(2).replace(/\.00$/, ".0").replace(/(\.\d)0$/, "$1")}×
              </button>
              {rateMenuOpen && (
                <div className="nce-rate-menu" role="menu">
                  {DOCK_RATES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="menuitemradio"
                      aria-checked={Math.abs(audio.rate - r) < 0.01}
                      className={Math.abs(audio.rate - r) < 0.01 ? "is-on" : ""}
                      onClick={() => handleRateChange(r)}
                    >
                      {r.toFixed(2).replace(/\.00$/, ".0").replace(/(\.\d)0$/, "$1")}×
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="nce-loop-wrap" ref={loopMenuRef}>
              <button
                type="button"
                className={`nce-dock-pill ${audio.loopMode !== "off" ? "is-on" : ""}`}
                onClick={() => setLoopMenuOpen((v) => !v)}
                aria-expanded={loopMenuOpen}
                aria-haspopup="menu"
                aria-label={`播放模式：${LOOP_LABELS[audio.loopMode]}`}
                title={`播放模式：${LOOP_LABELS[audio.loopMode]}（点击选择）`}
              >
                {audio.loopMode === "line" ? <Repeat1 size={15} /> : <Repeat size={15} />}
                <span className="nce-dock-pill-label">{LOOP_LABELS[audio.loopMode]}</span>
              </button>
              {loopMenuOpen && (
                <div className="nce-rate-menu nce-loop-menu" role="menu" aria-label="播放模式">
                  {LOOP_OPTIONS.map((opt) => {
                    const on = audio.loopMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        className={on ? "is-on" : ""}
                        onClick={() => {
                          audio.setLoopMode(opt.mode);
                          setLoopMenuOpen(false);
                        }}
                      >
                        {opt.mode === "line" ? <Repeat1 size={14} /> : opt.mode === "lesson" ? <Repeat size={14} /> : <ArrowRight size={14} />}
                        <span className="nce-loop-opt">
                          <span>{opt.label}</span>
                          <small>{opt.hint}</small>
                        </span>
                        {on && <Check size={14} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              className={`nce-dock-pill ${audio.shadowing ? "is-on" : ""}`}
              onClick={() => audio.setShadowing(!audio.shadowing)}
              aria-pressed={audio.shadowing}
              title="跟读模式：每句播完自动停顿留白"
            >
              <Mic size={15} />
              <span className="nce-dock-pill-label">跟读</span>
            </button>

            <LessonDockPlayer />
          </div>
        </div>
      </aside>,
          document.body,
        )}

      {reportOpen && reportLessonId && (
        <LessonReport
          book={lesson.book}
          lessonId={reportLessonId}
          title={lesson.titleEn || lesson.lessonLabel}
          onClose={closeReport}
        />
      )}
    </div>
  );
}
