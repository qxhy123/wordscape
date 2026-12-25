// 打字练习：罗马字 / 例句 / 听写，三种模式 × 本级词库、最近学习、收藏、待复习（原 assets/typing.js）。
import { ArrowLeft, ArrowRight, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "../ui/Toast";
import { LEVEL_NAMES, LEVELS, loadAllLevels, loadExamples } from "./data";
import { speakExample, speakWord, stopSpeech } from "./audio";
import { useAsync, useWordPool } from "./hooks";
import { todayISO } from "./srs";
import { addTypingRecord, useVocabState } from "./store";
import { TypingHistory } from "./TypingHistory";
import type { Example, ExampleIndex, Level, VocabStoreState, VocabWord } from "./types";

export type TypingMode = "romaji" | "sentence" | "dictation";
export type TypingSource = "level" | "recent" | "saved" | "due";
export const MODES: [TypingMode, string, string][] = [
  ["romaji", "罗马字输入", "看中文与假名，输入罗马字"],
  ["sentence", "例句输入", "看中文，输入完整日文例句"],
  ["dictation", "听写", "听发音，写出假名"],
];
export const SOURCES: [TypingSource, string][] = [
  ["level", "本级词库"],
  ["recent", "最近学习"],
  ["saved", "我的收藏"],
  ["due", "待复习"],
];
const ROUND_SIZE = 10;

interface Item {
  word: VocabWord;
  target: string;
  prompt: string;
  example?: Example;
}
interface Result {
  exact: boolean;
  accuracy: number;
  marks: { actual: string; ok: boolean }[];
  wpm: number;
  word: VocabWord;
}
interface Round {
  mode: TypingMode;
  source: TypingSource;
  level: Level;
  items: Item[];
  index: number;
  started: number;
  correctChars: number;
  totalChars: number;
  results: Result[];
  answer: Result | null;
}

function cardIds(state: VocabStoreState, source: TypingSource): string[] {
  const cards = Object.values(state.cards);
  if (source === "recent")
    return cards
      .filter((card) => card.introduced)
      .sort((a, b) => String(b.last || "").localeCompare(String(a.last || "")))
      .map((card) => card.id);
  if (source === "saved") return cards.filter((card) => card.saved).map((card) => card.id);
  if (source === "due") return cards.filter((card) => card.introduced && card.due <= todayISO()).map((card) => card.id);
  return [];
}

const exampleFor = (examples: ExampleIndex | null, word: VocabWord) => (examples?.[word.id] || []).find((e) => e.j && e.c);

function compare(target: string, typed: string) {
  let correct = 0;
  const length = Math.max(target.length, typed.length);
  const marks: Result["marks"] = [];
  for (let index = 0; index < length; index += 1) {
    const expected = target[index] || "";
    const actual = typed[index] || "";
    const ok = expected.toLowerCase() === actual.toLowerCase();
    if (ok && actual) correct += 1;
    marks.push({ actual, ok });
  }
  return { correct, marks, accuracy: target.length ? Math.round((correct / target.length) * 100) : 0 };
}

const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const wpmOf = (correctChars: number, started: number) =>
  Math.max(0, Math.round(correctChars / 5 / Math.max(0.05, (Date.now() - started) / 60000)));

function playItem(item: Item, mode: TypingMode): void {
  if (mode === "sentence" && item.example) void speakExample(item.example.a, item.example.j);
  else void speakWord(item.word.id, item.word.reading);
}

export function TypingView() {
  const state = useVocabState();
  const [mode, setMode] = useState<TypingMode>("romaji");
  const [source, setSource] = useState<TypingSource>("level");
  const [level, setLevel] = useState<Level>(state.settings.level);
  const [round, setRound] = useState<Round | null>(null);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const examples = useAsync(() => loadExamples(), []);
  const levelPool = useWordPool([level]);
  // 最近/收藏/待复习的词可能跨级别：只在选中这些词源时加载全部级别。
  const all = useAsync(source === "level" ? null : () => loadAllLevels(), [source === "level"]);

  const candidates = (src: TypingSource): VocabWord[] => {
    let words: VocabWord[];
    if (src === "level") words = levelPool.words;
    else {
      const byId = new Map((all.data || []).map((word) => [word.id, word]));
      words = cardIds(state, src)
        .map((id) => byId.get(id))
        .filter((word): word is VocabWord => Boolean(word));
    }
    return mode === "sentence" ? words.filter((word) => exampleFor(examples.data, word)) : words;
  };

  const finished = round !== null && round.index >= round.items.length;
  const current = round && !finished ? round.items[round.index] : null;

  useEffect(() => {
    if (current && !round?.answer) inputRef.current?.focus();
    if (!current || round?.answer || round?.mode !== "dictation" || !state.settings.autoSpeak) return;
    const timer = window.setTimeout(() => playItem(current, round.mode), 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.index, round?.answer, current]);

  useEffect(() => () => stopSpeech(), []);

  // 完成一轮：写入练习历史（只记录速度与准确率，不改变复习排期）。
  useEffect(() => {
    if (!round || !finished) return;
    addTypingRecord({
      at: Date.now(),
      mode: round.mode,
      source: round.source,
      level: round.level,
      wpm: wpmOf(round.correctChars, round.started),
      accuracy: round.totalChars ? Math.round((round.correctChars / round.totalChars) * 100) : 0,
      items: round.items.length,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const start = () => {
    const words = candidates(source);
    if (!words.length) {
      toast("这个词源暂时没有可练习的词。", "warn");
      return;
    }
    const picked = words
      .slice()
      .sort(() => Math.random() - 0.5)
      .slice(0, Math.min(ROUND_SIZE, words.length));
    const items: Item[] = picked.map((word) => {
      if (mode === "sentence") {
        const example = exampleFor(examples.data, word) as Example;
        return { word, target: example.j, prompt: example.c, example };
      }
      if (mode === "dictation") return { word, target: word.reading, prompt: "" };
      return { word, target: word.romaji || word.reading, prompt: word.meanings[0] || "" };
    });
    setRound({ mode, source, level, items, index: 0, started: Date.now(), correctChars: 0, totalChars: 0, results: [], answer: null });
    setDraft("");
  };

  const submit = () => {
    if (!round || !current || round.answer) return;
    if (!draft.trim()) {
      toast("先输入内容再提交。", "warn");
      return;
    }
    const compared = compare(current.target, draft);
    const result: Result = {
      exact: normalize(current.target) === normalize(draft),
      accuracy: compared.accuracy,
      marks: compared.marks,
      wpm: wpmOf(compared.correct, round.started),
      word: current.word,
    };
    setRound({
      ...round,
      correctChars: round.correctChars + compared.correct,
      totalChars: round.totalChars + current.target.length,
      results: [...round.results, result],
      answer: result,
    });
    setDraft("");
  };

  const next = () => round && setRound({ ...round, index: round.index + 1, answer: null });
  const records = state.practice.typing || [];
  const best = records.reduce((max, item) => Math.max(max, item.wpm || 0), 0);
  const modeLabel = (m: string) => MODES.find((item) => item[0] === m)?.[1] || "罗马字输入";
  const sourceLabel = (s: string) => SOURCES.find((item) => item[0] === s)?.[1] || "本级词库";

  if (round && finished) {
    const wpm = wpmOf(round.correctChars, round.started);
    const accuracy = round.totalChars ? Math.round((round.correctChars / round.totalChars) * 100) : 0;
    return (
      <section className="jv-quiz-card jv-center jv-typing-summary">
        <p className="eyebrow">完成</p>
        <h1 className="jv-title">{wpm} WPM</h1>
        <p className="lede jv-center-lede">
          准确率 {accuracy}% · {round.items.length} 个词 · 历史最佳 {Math.max(best, wpm)} WPM
        </p>
        <div className="chips jv-center-actions">
          {round.results.map((result, index) => (
            <span key={index} className={`chip ${result.exact ? "jv-chip-ok" : ""}`} lang="ja">
              {result.word.word}
            </span>
          ))}
        </div>
        <div className="jv-actions jv-center-actions">
          <button className="btn btn-primary" type="button" onClick={start}>再来一轮</button>
          <button className="btn btn-ghost" type="button" onClick={() => setRound(null)}>换模式</button>
        </div>
      </section>
    );
  }

  if (round && current) {
    const result = round.answer;
    return (
      <section className="jv-quiz-card jv-typing-round">
        <div className="jv-quiz-top">
          <button className="btn btn-ghost jv-btn-sm" type="button" onClick={() => setRound(null)}>
            <ArrowLeft size={14} /> 退出
          </button>
          <span className="jv-quiz-score">{round.index + 1} / {round.items.length}</span>
        </div>
        <div className="jv-progress"><i style={{ width: `${Math.round((round.index / round.items.length) * 100)}%` }} /></div>
        <p className="jv-quiz-type">
          {modeLabel(round.mode)} · {round.source === "level" ? `${round.level} 词库` : sourceLabel(round.source)}
        </p>
        {round.mode === "dictation" ? (
          <p className="jv-typing-prompt">听发音，写出假名</p>
        ) : (
          <p className="jv-typing-prompt">{current.prompt}</p>
        )}
        {round.mode === "romaji" && <p className="jv-typing-reading" lang="ja">{current.word.reading}</p>}
        {round.mode !== "romaji" && (
          <p className="jv-center-actions">
            <button className="btn btn-ghost jv-btn-sm" type="button" onClick={() => playItem(current, round.mode)}>
              <Volume2 size={15} /> 再听一遍
            </button>
          </p>
        )}
        {round.mode === "sentence" && <p className="jv-note jv-center">根据中文输入完整日文例句；标点计入准确率。</p>}
        {!result && (
          <form className="jv-typing-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
            {round.mode === "sentence" ? (
              <textarea
                ref={inputRef}
                rows={2}
                lang="ja"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="输入完整日文例句，Enter 提交"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    submit();
                  }
                }}
              />
            ) : (
              <input
                ref={inputRef}
                lang={round.mode === "dictation" ? "ja" : "en"}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={round.mode === "dictation" ? "输入假名" : "输入罗马字"}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            )}
            <button className="btn btn-primary" type="submit">提交</button>
          </form>
        )}
        {result && (
          <div className={`jv-feedback ${result.exact ? "is-ok" : "is-bad"}`}>
            <div>
              <p>
                <strong>{result.exact ? "完全正确" : "对照答案"}</strong> · 准确率 {result.accuracy}% · {result.wpm} WPM
              </p>
              <p className="jv-diff" lang="ja">
                {result.marks.map((mark, index) => (
                  <span key={index} className={mark.ok ? "ok" : "bad"}>{mark.actual || "␣"}</span>
                ))}
              </p>
              <p className="jv-typing-answer" lang="ja">{current.target}</p>
            </div>
            <button className="btn btn-primary" type="button" onClick={next}>
              {round.index + 1 >= round.items.length ? "看结果" : "下一题"} <ArrowRight size={16} />
            </button>
          </div>
        )}
        <div className="jv-typing-live muted">
          <span>本轮 {wpmOf(round.correctChars, round.started)} WPM</span>
          <span>已答 {round.results.length} 题</span>
        </div>
      </section>
    );
  }

  const loading = (source === "level" ? levelPool.loading : all.loading) || (mode === "sentence" && examples.loading);
  const count = loading ? 0 : candidates(source).length;
  const roundSize = Math.min(ROUND_SIZE, count);
  return (
    <div className="jv-typing">
      <header className="jv-head">
        <p className="eyebrow">Practice</p>
        <h1 className="jv-title">让手，也记住它们。</h1>
        <p className="lede">看中文写罗马字、按中文默写例句，或者听发音写假名。练习只记录速度与准确率，不改变复习排期。</p>
      </header>
      <div className="jv-typing-setup">
        <section className="panel">
          <div className="jv-modes">
            {MODES.map(([key, label, note]) => (
              <button key={key} type="button" className={`jv-mode ${mode === key ? "is-on" : ""}`} onClick={() => setMode(key)}>
                <span className="jv-mode-icon">{key === "romaji" ? "Aa" : key === "sentence" ? "¶" : "♪"}</span>
                <b>{label}</b>
                <span>{note}</span>
                <em>{mode === key ? "已选" : "选择"}</em>
              </button>
            ))}
          </div>
          <p className="eyebrow jv-mt">选词范围</p>
          <div className="chips jv-mt-sm">
            {LEVELS.map((item) => (
              <button
                key={item}
                type="button"
                className={`chip-btn lv lv-${item} ${source === "level" && level === item ? "is-on" : ""}`}
                onClick={() => {
                  setLevel(item);
                  setSource("level");
                }}
                title={LEVEL_NAMES[item]}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="segmented jv-mt-sm">
            {SOURCES.map(([key, label]) => (
              <button key={key} type="button" className={source === key ? "is-on" : ""} onClick={() => setSource(key)}>
                {label}
              </button>
            ))}
          </div>
          <p className="jv-note">
            {loading
              ? "正在准备词表…"
              : roundSize
                ? `从${source === "level" ? `${level} ` : ""}${sourceLabel(source)}中随机选 ${roundSize} 个词（共 ${count} 个可练）。`
                : "这个词源还没有可练习的词。先学习、收藏或做错几个词再来。"}
          </p>
          <button className="btn btn-primary" type="button" disabled={!roundSize} onClick={start}>
            开始练习 <ArrowRight size={16} />
          </button>
        </section>
        <TypingHistory records={records} best={best} modeLabel={modeLabel} sourceLabel={sourceLabel} />
      </div>
    </div>
  );
}
