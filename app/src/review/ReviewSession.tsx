// 智能复习中心 · 本轮练习：冻结进入时的队列，逐项翻牌自评并生成完成报告。
import { ArrowRight, Check, Eye, RotateCcw, Volume2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { play, stopAudio } from "../lib/audio";
import { useStore } from "../store/store";
import { gradeItem } from "./schedule";
import type { ReviewItem, ReviewKind, ReviewResult } from "./types";
import "../styles/review-session.css";

const KIND_LABEL: Record<ReviewKind, string> = { word: "词汇", sentence: "难句", dictation: "听写" };
const LANG_LABEL: Record<"en" | "ja", string> = { en: "英语", ja: "日语" };

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total} 秒`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return seconds ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`;
}

function formatDueTime(ms: number | null, now: number): string {
  if (ms === null || !Number.isFinite(ms)) return "暂无排期";
  const date = new Date(ms);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const day = `${date.getMonth() + 1}月${date.getDate()}日 ${hours}:${minutes}`;
  return sameYear ? day : `${date.getFullYear()}年${day}`;
}

function cancelSpeech() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function speakJapanese(text: string, rate: number) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  stopAudio();
  cancelSpeech();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ja-JP";
  utterance.rate = rate * 0.95;
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").startsWith("ja"));
  const best = voices.find((v) => /premium|enhanced|natural|google/i.test(v.name)) || voices[0];
  if (best) utterance.voice = best;
  window.speechSynthesis.speak(utterance);
}

interface RawToken {
  lead: string;
  text: string;
}

interface DiffToken extends RawToken {
  ok: boolean;
}

interface DiffResult {
  expected: DiffToken[];
  actual: DiffToken[];
  matched: number;
  total: number;
  score: number;
}

/** 按拉丁词与 CJK 单字切词，保留原文空白，便于逐词对照听写。 */
function tokenize(text: string): RawToken[] {
  const out: RawToken[] = [];
  const re = /(\s*)([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[A-Za-z0-9]+(?:['’][A-Za-z]+)?[.,!?;:"“”()]*|[^\s])/gu;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (match[2]) out.push({ lead: match[1] ?? "", text: match[2] });
  }
  return out;
}

function buildDiff(expectedText: string, actualText: string): DiffResult | null {
  const expectedTokens = tokenize(expectedText);
  const actualTokens = tokenize(actualText);
  if (!expectedTokens.length || !actualTokens.length) return null;
  const a = expectedTokens.map((token) => token.text.toLocaleLowerCase());
  const b = actualTokens.map((token) => token.text.toLocaleLowerCase());
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const expected: DiffToken[] = [];
  const actual: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      expected.push({ ...expectedTokens[i], ok: true });
      actual.push({ ...actualTokens[j], ok: true });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      expected.push({ ...expectedTokens[i], ok: false });
      i++;
    } else {
      actual.push({ ...actualTokens[j], ok: false });
      j++;
    }
  }
  while (i < a.length) expected.push({ ...expectedTokens[i++], ok: false });
  while (j < b.length) actual.push({ ...actualTokens[j++], ok: false });
  const matched = expected.filter((token) => token.ok).length;
  const total = expectedTokens.length;
  return { expected, actual, matched, total, score: Math.round((matched / total) * 100) };
}

export function ReviewSession({ items, onExit }: { items: ReviewItem[]; onExit: () => void }) {
  const accent = useStore((s) => s.settings.accent);
  const [queue, setQueue] = useState<ReviewItem[]>(() => items.slice());
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<ReviewResult[]>([]);
  const [retrying, setRetrying] = useState(false);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState("");
  const startedAt = useRef(Date.now());
  const lock = useRef(false);
  const gradedRef = useRef(new Map<string, ReviewResult>());
  const revealRef = useRef<HTMLButtonElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const reportTitleRef = useRef<HTMLHeadingElement>(null);

  const current = index < queue.length ? queue[index] : undefined;
  const done = index >= queue.length && queue.length > 0;

  useEffect(() => {
    lock.current = false;
    stopAudio();
    if (index < queue.length) revealRef.current?.focus({ preventScroll: true });
  }, [index, queue]);

  useEffect(
    () => () => {
      stopAudio();
      cancelSpeech();
    },
    [],
  );

  useEffect(() => {
    if (revealed) answerRef.current?.focus({ preventScroll: true });
  }, [revealed]);

  useEffect(() => {
    if (typing) inputRef.current?.focus();
  }, [typing]);

  useEffect(() => {
    if (done) reportTitleRef.current?.focus({ preventScroll: true });
  }, [done]);

  const wrongItems = useMemo(() => {
    const wrong = new Set(results.filter((r) => !r.correct).map((r) => r.key));
    return queue.filter((item) => wrong.has(item.key));
  }, [queue, results]);

  const resultByKey = useMemo(() => {
    const map = new Map<string, ReviewResult>();
    for (const result of results) map.set(result.key, result);
    return map;
  }, [results]);

  const correctCount = results.filter((r) => r.correct).length;
  const accuracy = results.length ? Math.round((correctCount / results.length) * 100) : 0;
  const masteredCount = results.filter((r) => r.mastered).length;
  const elapsed = Date.now() - startedAt.current;
  const kindStats = (["word", "sentence", "dictation"] as const)
    .map((kind) => {
      const list = results.filter((r) => r.kind === kind);
      return { kind, total: list.length, correct: list.filter((r) => r.correct).length };
    })
    .filter((entry) => entry.total > 0);
  const kindSummary = kindStats.map((entry) => `${KIND_LABEL[entry.kind]} ${entry.correct}/${entry.total}`).join(" · ");
  const dueValues = results
    .map((r) => r.nextDue)
    .filter((due): due is number => due !== null && Number.isFinite(due));
  const nextDue = dueValues.length ? Math.min(...dueValues) : null;

  const diff = useMemo(
    () =>
      current?.kind === "dictation" && revealed && input.trim() ? buildDiff(current.front, input) : null,
    [current, revealed, input],
  );

  const reveal = () => {
    if (!current || revealed) return;
    setRevealed(true);
  };

  const speak = (rate = 1) => {
    if (!current) return;
    const text = current.front;
    cancelSpeech();
    if (current.audio) {
      void play(current.audio, text, accent, rate);
    } else if (current.lang === "ja") {
      speakJapanese(text, rate);
    } else {
      void play(null, text, accent, rate);
    }
  };

  const grade = (correct: boolean) => {
    if (!current || lock.current) return;
    lock.current = true;
    setError("");
    try {
      let result: ReviewResult;
      if (retrying) {
        const prior = gradedRef.current.get(current.key);
        result = {
          key: current.key,
          at: Date.now(),
          correct,
          mastered: prior?.mastered ?? current.mastered,
          nextDue: prior ? prior.nextDue : current.due,
          kind: current.kind,
          lang: current.lang,
        };
      } else {
        result = gradeItem(current, correct);
        gradedRef.current.set(current.key, result);
      }
      setResults((prev) => [...prev, result]);
      setRevealed(false);
      setInput("");
      setTyping(false);
      setIndex((i) => i + 1);
    } catch (err) {
      lock.current = false;
      setError(err instanceof Error && err.message ? err.message : "评分写入失败，可直接退出本轮练习。");
    }
  };

  const retryWrong = () => {
    if (!wrongItems.length) return;
    cancelSpeech();
    stopAudio();
    setQueue(wrongItems);
    setIndex(0);
    setResults([]);
    setRetrying(true);
    setRevealed(false);
    setInput("");
    setTyping(false);
    setError("");
    lock.current = false;
    startedAt.current = Date.now();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
      ) {
        return;
      }
      const native = Boolean(target && (target.tagName === "BUTTON" || target.tagName === "A"));
      const isSpace = e.key === " " || e.key === "Spacebar";
      if (!revealed) {
        if ((isSpace || e.key === "Enter") && !native) {
          e.preventDefault();
          reveal();
        }
        return;
      }
      if (e.key === "1") {
        e.preventDefault();
        grade(false);
      } else if (e.key === "2") {
        e.preventDefault();
        grade(true);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        speak();
      } else if (isSpace && !native) {
        e.preventDefault();
        speak();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!queue.length) {
    return (
      <div className="rv-session">
        <section className="rv-report rv-report-empty">
          <div className="rv-report-head">
            <h1 className="rv-report-title">没有可复习的条目</h1>
          </div>
          <p className="rv-report-lede">本次没有需要练习的条目，返回复习中心重新选择即可。</p>
          <div className="rv-report-actions">
            <button type="button" className="btn btn-primary" onClick={onExit}>
              返回复习中心
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (done) {
    return (
      <div className="rv-session">
        <section className="rv-report" aria-labelledby="rv-report-title">
          <div className="rv-report-head">
            <h1 id="rv-report-title" className="rv-report-title" tabIndex={-1} ref={reportTitleRef}>
              {wrongItems.length ? "这一轮复习完成" : "全部记住，漂亮！"}
            </h1>
            <p className="rv-report-lede">
              本轮共复习 {results.length} 项，自评记住 {correctCount} 项，用时 {formatDuration(elapsed)}
              {kindSummary ? ` · ${kindSummary}` : ""}。
            </p>
          </div>

          <dl className="rv-stats" aria-label="本轮结果">
            <div className="rv-stat">
              <dt>自评正确率</dt>
              <dd>
                {accuracy}
                <small>%</small>
              </dd>
              <dd className="rv-stat-sub">
                记住 {correctCount} / {results.length} 项
              </dd>
            </div>
            <div className="rv-stat">
              <dt>实际掌握</dt>
              <dd>
                {masteredCount}
                <small>项</small>
              </dd>
              <dd className="rv-stat-sub">按各记忆系统当前判定</dd>
            </div>
            <div className="rv-stat rv-stat-due">
              <dt>下次到期</dt>
              <dd className="rv-stat-date">{formatDueTime(nextDue, Date.now())}</dd>
              <dd className="rv-stat-sub">
                {retrying ? "错题回顾不改动原排期" : dueValues.length ? `${dueValues.length} 项已排期` : "本轮未产生排期"}
              </dd>
            </div>
          </dl>

          {wrongItems.length > 0 ? (
            <div className="rv-mistakes">
              <div className="rv-section-head">
                <h2>需要再看看</h2>
                <span className="rv-section-count">{wrongItems.length} 项</span>
              </div>
              <ul className="rv-mistake-list">
                {wrongItems.map((item) => {
                  const result = resultByKey.get(item.key);
                  const due = result ? result.nextDue : item.due;
                  return (
                    <li key={item.key} className="rv-mistake">
                      <div className="rv-mistake-main">
                        <div className="rv-mistake-meta">
                          <span className={`rv-kind is-${item.kind}`}>{KIND_LABEL[item.kind]}</span>
                          <span className="rv-lang">{LANG_LABEL[item.lang]}</span>
                        </div>
                        <p className="rv-mistake-front" lang={item.lang}>
                          {item.front}
                        </p>
                        {item.back && <p className="rv-mistake-back">{item.back}</p>}
                      </div>
                      <div className="rv-mistake-side">
                        <span className="rv-mistake-due">{formatDueTime(due, Date.now())}</span>
                        {item.href && (
                          <a className="rv-source-link" href={item.href}>
                            查看原项 <ArrowRight size={12} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <p className="rv-empty-note">本轮没有错题，继续保持。</p>
          )}

          <p className="rv-report-footnote">
            {retrying
              ? "错题回顾只做本轮自评，不会重复写入 FSRS 或历史记录。"
              : "自评结果已写回各记忆系统，下次到期时间以系统排期为准。"}
          </p>

          <div className="rv-report-actions">
            {wrongItems.length > 0 ? (
              <>
                <button type="button" className="btn btn-primary" onClick={retryWrong}>
                  <RotateCcw size={15} aria-hidden="true" /> 只练刚才的错题（{wrongItems.length}）
                </button>
                <button type="button" className="btn btn-ghost" onClick={onExit}>
                  返回复习中心
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={onExit}>
                返回复习中心
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (!current) return null;

  const isDictation = current.kind === "dictation";
  const audioLabel = isDictation ? "播放原句" : current.kind === "word" ? "听发音" : "听原句";
  const answerKicker = current.kind === "word" ? "中文释义" : "参考译文";
  const isCjkLine = current.lang === "ja";

  return (
    <div className="rv-session">
      <header className="rv-top">
        <button type="button" className="rv-exit" onClick={onExit}>
          <X size={15} aria-hidden="true" /> 退出
        </button>
        <div className="rv-progress-group">
          <div className="rv-progress-meta">
            <span>
              {KIND_LABEL[current.kind]} · {current.label}
            </span>
            <span>
              第 {Math.min(index + 1, queue.length)} / {queue.length} 项
            </span>
          </div>
          <div
            className="rv-progress"
            role="progressbar"
            aria-label="本轮复习进度"
            aria-valuemin={0}
            aria-valuemax={queue.length}
            aria-valuenow={index}
          >
            <i style={{ width: `${(index / queue.length) * 100}%` }} />
          </div>
        </div>
      </header>

      <section className={`rv-card${revealed ? " is-revealed" : ""}`} aria-label="复习卡片">
        <div className="rv-meta">
          <span className={`rv-kind is-${current.kind}`}>{KIND_LABEL[current.kind]}</span>
          <span className="rv-lang">{LANG_LABEL[current.lang]}</span>
          <span className="rv-label">{current.label}</span>
        </div>

        <div className="rv-stage">
          {isDictation ? (
            revealed ? (
              <>
                <div className="rv-answer" ref={answerRef} tabIndex={-1}>
                  <p className="rv-answer-kicker">听写原文</p>
                  <p className="rv-answer-text" lang={current.lang}>
                    {current.front}
                  </p>
                  {current.back && (
                    <>
                      <p className="rv-answer-kicker">译文</p>
                      <p className="rv-answer-text" lang="zh-CN">
                        {current.back}
                      </p>
                    </>
                  )}
                  {diff && (
                    <div className="rv-diff">
                      <p className="rv-diff-score">
                        听写对比：命中 {diff.matched} / {diff.total} 处（{diff.score}%）
                        <span> 红字遗漏 · 删除线多写</span>
                      </p>
                      <p className={`rv-diff-line${isCjkLine ? " is-cjk" : ""}`} lang={current.lang}>
                        <span className="rv-diff-legend">原文 </span>
                        {diff.expected.map((part, i) => (
                          <span key={i}>
                            {part.lead}
                            <span className={part.ok ? "is-ok" : "is-miss"}>{part.text}</span>
                          </span>
                        ))}
                      </p>
                      <p className={`rv-diff-line${isCjkLine ? " is-cjk" : ""}`} lang={current.lang}>
                        <span className="rv-diff-legend">我的 </span>
                        {diff.actual.map((part, i) => (
                          <span key={i}>
                            {part.lead}
                            <span className={part.ok ? "is-ok" : "is-extra"}>{part.text}</span>
                          </span>
                        ))}
                      </p>
                    </div>
                  )}
                  {current.href && (
                    <a className="rv-source-link" href={current.href}>
                      查看原项 <ArrowRight size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>
                <div className="rv-actions">
                  <button type="button" className="btn btn-ghost rv-audio-btn" onClick={() => speak(1)}>
                    <Volume2 size={15} aria-hidden="true" /> 重听原句
                  </button>
                  <button type="button" className="btn btn-ghost rv-audio-btn" onClick={() => speak(0.8)}>
                    慢速
                  </button>
                </div>
              </>
            ) : (
              <div className="rv-dictation">
                <div className="rv-listen">
                  <button type="button" className="rv-audio-primary" onClick={() => speak(1)}>
                    <Volume2 size={18} aria-hidden="true" /> 播放原句
                  </button>
                  <button type="button" className="btn btn-ghost rv-audio-btn" onClick={() => speak(0.8)}>
                    慢速播放
                  </button>
                </div>
                <p className="rv-hint rv-hint-left">
                  先听原句回忆原文；可以先把听到的内容写下来再显示答案，也可以直接显示答案对照。
                </p>
                {typing && (
                  <textarea
                    ref={inputRef}
                    className="rv-input"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="在这里写下你听到的原文"
                    aria-label="听写你的答案"
                    lang={current.lang}
                    rows={4}
                    spellCheck={false}
                    autoComplete="off"
                  />
                )}
                <div className="rv-actions rv-dictation-actions">
                  {!typing && (
                    <button type="button" className="btn btn-ghost rv-audio-btn" onClick={() => setTyping(true)}>
                      先写下来
                    </button>
                  )}
                  <button ref={revealRef} type="button" className="btn btn-primary rv-reveal-btn" onClick={reveal}>
                    <Eye size={16} aria-hidden="true" /> 显示答案 <kbd>Space</kbd>
                  </button>
                </div>
              </div>
            )
          ) : (
            <>
              <p
                className={current.kind === "word" ? "rv-front-word" : "rv-front-sentence"}
                lang={current.lang}
              >
                {current.front}
              </p>
              {revealed ? (
                <div className="rv-answer" ref={answerRef} tabIndex={-1}>
                  <p className="rv-answer-kicker">{answerKicker}</p>
                  <p className="rv-answer-text" lang="zh-CN">
                    {current.back}
                  </p>
                  {current.href && (
                    <a className="rv-source-link" href={current.href}>
                      查看原项 <ArrowRight size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>
              ) : (
                <p className="rv-hint">
                  {current.kind === "sentence"
                    ? "先根据中文句意回忆原句，再翻面看译文。按空格键也可翻面。"
                    : "先回忆词义，再翻面看中文。按空格键也可翻面。"}
                </p>
              )}
              <div className="rv-actions">
                <button type="button" className="btn btn-ghost rv-audio-btn" onClick={() => speak(1)}>
                  <Volume2 size={15} aria-hidden="true" /> {revealed ? "重听原文" : audioLabel}
                </button>
                <button type="button" className="btn btn-ghost rv-audio-btn" onClick={() => speak(0.8)}>
                  慢速
                </button>
                {!revealed && (
                  <button ref={revealRef} type="button" className="btn btn-primary rv-reveal-btn" onClick={reveal}>
                    <Eye size={16} aria-hidden="true" /> 显示中文 <kbd>Space</kbd>
                  </button>
                )}
              </div>
            </>
          )}

          {revealed && (
            <div className="rv-rate" role="group" aria-label="自评结果">
              <div className="rv-rate-copy">
                <p className="rv-rate-title">看答案后，诚实地自评</p>
                <p className="rv-rate-hint">
                  {retrying
                    ? "错题回顾只记录本轮自评，不会再次写入排期；按 1 / 2 评分，R 重听原文。"
                    : "按 1 表示还没记住，按 2 表示记住了；R 重听原文。"}
                </p>
              </div>
              <div className="rv-rate-actions">
                <button type="button" className="rv-rate-btn is-forgot" onClick={() => grade(false)}>
                  <X size={16} aria-hidden="true" /> 还没记住 <kbd>1</kbd>
                </button>
                <button type="button" className="rv-rate-btn is-remember" onClick={() => grade(true)}>
                  <Check size={16} aria-hidden="true" /> 记住了 <kbd>2</kbd>
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="rv-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
