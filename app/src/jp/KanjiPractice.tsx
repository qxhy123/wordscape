/* 课文汉字记忆练习：回想卡片、看词写假名、听音选词、词义辨认、形近字词。 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlternateReadingNote } from "./KanjiDetail";
import { KanjiPracticeSide } from "./KanjiPracticeSide";
import { hasAudio, normalizeKana, originLabel, wordMeaning, wordReadings, type KanjiIndex } from "./kanjiModel";
import { KANJI_MODES, shapeForWord } from "./kanjiQuiz";
import type { KanjiProgress } from "./kanjiProgress";
import { createKanjiSession, nextKanjiQuestion, type KanjiPracticeConfig, type KanjiSession } from "./kanjiSession";
import type { KanaFeedback } from "./kanaSession";
import type { KanjiWord } from "./types";

export interface KanjiPlayOptions {
  concealed?: boolean;
  onStarted?: () => void;
}

export function KanjiPractice({
  index,
  progress,
  config,
  onConfig,
  restartNonce,
  onRecord,
  onSelf,
  onPlay,
  onStop,
}: {
  index: KanjiIndex;
  progress: KanjiProgress;
  config: KanjiPracticeConfig;
  onConfig: (patch: Partial<KanjiPracticeConfig>) => void;
  restartNonce: number;
  onRecord: (id: string, correct: boolean) => void;
  onSelf: (id: string, known: boolean) => void;
  onPlay: (word: KanjiWord, options?: KanjiPlayOptions) => void;
  onStop: (message?: string) => void;
}) {
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [session, setSession] = useState<KanjiSession>(() => createKanjiSession(index, progress, config));
  const [feedback, setFeedback] = useState<KanaFeedback>({ text: "", tone: "info" });
  const [answer, setAnswer] = useState("");
  const composing = useRef(false);

  const start = () => {
    onStop();
    setSession(createKanjiSession(index, progressRef.current, config));
    setFeedback({ text: "", tone: "info" });
    setAnswer("");
  };
  useEffect(start, [config, restartNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const word = session.queue[session.index];
  const mode = config.mode;
  const title = KANJI_MODES.find((m) => m.id === mode)?.title || "";
  const lastQuestion = session.index === session.queue.length - 1;

  const answerQuestion = (correct: boolean, pick: string | null = null) => {
    if (!word || session.answered || session.completed || (mode === "listen" && !session.heard)) return;
    onRecord(word.id, correct);
    setSession((s) => ({
      ...s,
      answered: true,
      attempts: s.attempts + 1,
      correct: s.correct + (correct ? 1 : 0),
      wrongPick: correct ? null : pick,
    }));
    setFeedback({
      text: `${correct ? "正确。" : "这一题加入待复习。"}「${word.expression}」读作「${word.reading}」：${wordMeaning(word)}`,
      tone: correct ? "success" : "error",
    });
  };

  const selfAnswer = (known: boolean) => {
    if (!word || !session.revealed || session.answered) return;
    onSelf(word.id, known);
    setSession((s) => ({
      ...s,
      answered: true,
      selfKnown: s.selfKnown + (known ? 1 : 0),
      selfMisses: s.selfMisses + (known ? 0 : 1),
    }));
    setFeedback({
      text: known ? "已记录自评。再用“看词写假名”检查一次。" : "已加入待复习。客观题连续答对两次后会移出。",
      tone: "info",
    });
  };

  const listen = () => {
    if (!word) return;
    const serial = session.serial;
    const at = session.index;
    onPlay(word, {
      concealed: mode === "listen" && !session.answered,
      onStarted: () =>
        setSession((s) => (s.serial === serial && s.index === at && mode === "listen" ? { ...s, heard: true } : s)),
    });
  };

  const next = () => {
    if (!session.answered || session.completed) return;
    onStop();
    setAnswer("");
    setFeedback({ text: "", tone: "info" });
    setSession((s) => nextKanjiQuestion(index, s));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (composing.current || !word || session.answered || !answer.trim()) return;
    answerQuestion(wordReadings(word).some((reading) => normalizeKana(answer) === normalizeKana(reading)));
  };

  const emptyReason = config.reviewOnly
    ? "当前范围没有适合这项练习的待复习词。"
    : mode === "meaning"
      ? "当前范围没有足够的常用词义对照题。"
      : mode === "shape"
        ? "当前范围没有可对照的形近字词。"
        : mode === "listen"
          ? "当前范围没有至少两个读音不同、带音频的词。"
          : "当前范围没有可用于练习的清晰假名词项。";

  const meta = !session.queue.length
    ? "当前没有题目"
    : session.completed
      ? `本轮 ${session.queue.length} 题已完成`
      : `第 ${session.index + 1} / ${session.queue.length} 题 · ${word?.origin === "dictionary" ? "补充例词" : "课内表达"}`;
  const audio = word ? hasAudio(index, word) : false;
  const showReplay =
    !session.completed && audio && mode !== "write" && (mode !== "flash" || session.revealed) && Boolean(word);
  const shape = word && mode === "shape" ? shapeForWord(word, session.optionPool, config.shapeSet) : undefined;
  const showNote = Boolean(word?.note) && (session.answered || session.revealed);

  return (
    <div className="jpt-practice-layout">
      <KanjiPracticeSide books={index.data.books} config={config} onConfig={onConfig} onRestart={start} />
      <div className="jpt-practice-stage">
        <div className="jpt-practice-head">
          <h3 id="kanji-practice-title">{title}</h3>
          <p className="jpt-muted">{meta}</p>
        </div>
        <div className="jpt-practice-card">
          {!session.queue.length ? (
            <div>
              <p>{emptyReason}</p>
              <p className="jpt-muted">可以扩大册课范围、关闭“只练待复习”，或换一种练习。</p>
            </div>
          ) : session.completed ? (
            <div className="jpt-result">
              <h4>这一轮完成了</h4>
              {mode === "flash" ? (
                <>
                  <p>
                    自评想起来 <strong>{session.selfKnown}</strong> 个，还需复习 {session.selfMisses} 个。
                  </p>
                  <p>自评不计入连续答对；换“看词写假名”再检查一次。</p>
                </>
              ) : (
                <>
                  <p>
                    答对{" "}
                    <strong>
                      {session.correct} / {session.attempts}
                    </strong>{" "}
                    题。
                  </p>
                  <p>答错的词已进入待复习，连续答对两次后移出。</p>
                </>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={start}>
                按当前范围再练一轮
              </button>
            </div>
          ) : word ? (
            <>
              <span className={`jpt-badge${word.origin === "dictionary" ? " is-dictionary" : ""}`}>{originLabel(word)}</span>
              {mode === "flash" && (
                <>
                  <p className="jpt-prompt">先自己读一遍，再回想中文意思。</p>
                  <p className="jpt-word" lang="ja">{word.expression}</p>
                  {!session.revealed ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setSession((s) => (s.answered ? s : { ...s, revealed: true }))}
                    >
                      显示读音和词义
                    </button>
                  ) : (
                    <div className="jpt-flash-back">
                      <p className="jpt-reading" lang="ja">{word.reading}</p>
                      <AlternateReadingNote word={word} />
                      <p className="jpt-meaning">{wordMeaning(word)}</p>
                      {audio && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPlay(word)}>
                          ▶ 听完整词语
                        </button>
                      )}
                      <div className="jpt-actions">
                        <button type="button" className="btn btn-sage btn-sm" disabled={session.answered} onClick={() => selfAnswer(true)}>
                          想起来了
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={session.answered} onClick={() => selfAnswer(false)}>
                          还需复习
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
              {mode === "write" && (
                <>
                  <p className="jpt-prompt">写出整个词语的假名读法。</p>
                  <p className="jpt-word" lang="ja">{word.expression}</p>
                  <p className="jpt-meaning">{wordMeaning(word)}</p>
                  <form className="jpt-recall" onSubmit={submit}>
                    <label className="jpt-field">
                      <span>平假名或片假名均可，保留长音和促音</span>
                      <input
                        className="jpt-input"
                        type="text"
                        lang="ja"
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        required
                        value={answer}
                        disabled={session.answered}
                        onChange={(e) => setAnswer(e.target.value)}
                        onCompositionStart={() => (composing.current = true)}
                        onCompositionEnd={() => (composing.current = false)}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={session.answered}>
                      检查答案
                    </button>
                  </form>
                </>
              )}
              {mode === "listen" && (
                <>
                  <p className="jpt-prompt">先点按钮听音，再选听到的完整词语。</p>
                  <button type="button" className="btn btn-primary" onClick={listen}>
                    ▶ 听题目中的完整词语
                  </button>
                  <p className="jpt-prompt">
                    {session.heard ? "选出刚才听到的完整词语。" : "播放后可作答。选项中不混入相同读音。"}
                  </p>
                </>
              )}
              {mode === "meaning" && (
                <>
                  <p className="jpt-prompt">选出这个词的中文意思。</p>
                  <p className="jpt-word" lang="ja">{word.expression}</p>
                  <p className="jpt-reading" lang="ja">{word.reading}</p>
                  <p className="jpt-hint">用词义区分清楚的常用词练习。</p>
                </>
              )}
              {mode === "shape" && (
                <>
                  <p className="jpt-prompt">结合读音和词义，选出正确的词形。</p>
                  <p className="jpt-reading" lang="ja">{word.reading}</p>
                  <p className="jpt-meaning">{wordMeaning(word)}</p>
                  {shape && (
                    <p className="jpt-hint">
                      字形对照：{shape.chars.join("・")} · {shape.note}
                    </p>
                  )}
                </>
              )}
              {session.options.length > 0 && (
                <div className={`jpt-options${mode === "meaning" ? " is-text" : ""}`}>
                  {session.options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      lang={mode === "meaning" ? undefined : "ja"}
                      disabled={session.answered || (mode === "listen" && !session.heard)}
                      className={
                        session.answered && option.id === word.id
                          ? "is-correct"
                          : session.wrongPick === option.id
                            ? "is-wrong"
                            : ""
                      }
                      onClick={() => answerQuestion(option.id === word.id, option.id)}
                    >
                      {mode === "meaning" ? wordMeaning(option) : option.expression}
                    </button>
                  ))}
                </div>
              )}
              {session.answered && mode !== "flash" && <AlternateReadingNote word={word} />}
              {showNote && <p className="jpt-hint">用法提示：{word.note}</p>}
            </>
          ) : null}
        </div>
        <p className={`jpt-feedback is-${feedback.tone}`} role="status" aria-live="polite">
          {feedback.text}
        </p>
        <div className="jpt-actions">
          {session.answered && !session.completed && (
            <button type="button" className="btn btn-primary btn-sm" onClick={next}>
              {lastQuestion ? "查看本轮记录 →" : "下一题 →"}
            </button>
          )}
          {showReplay && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={listen}>
              再听一次
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onStop("播放已停止。")}>
            停止播放
          </button>
        </div>
      </div>
    </div>
  );
}
