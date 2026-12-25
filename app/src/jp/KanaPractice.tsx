/* 五十音记忆练习：五种练习方式、侧栏设置与题卡。 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { KanaPracticeSide } from "./KanaPracticeSide";
import {
  KANA_MODE_TITLE,
  kanaAcceptedAnswers,
  kanaEquivalentNote,
  kanaGlyph,
  normalizeKanaAnswer,
  type KanaClipSpec,
  type KanaProgress,
} from "./kanaModel";
import {
  advanceKanaSession,
  createKanaSession,
  currentKanaItem,
  type KanaFeedback,
  type KanaPracticeConfig,
  type KanaSession,
} from "./kanaSession";
import type { KanaData, KanaItem } from "./types";

export function KanaPractice({
  data,
  byId,
  progress,
  config,
  onConfig,
  restartNonce,
  onRecord,
  onSelf,
  onPlay,
  onStop,
}: {
  data: KanaData;
  byId: Map<string, KanaItem>;
  progress: KanaProgress;
  config: KanaPracticeConfig;
  onConfig: (patch: Partial<KanaPracticeConfig>) => void;
  restartNonce: number;
  onRecord: (id: string, correct: boolean) => void;
  onSelf: (id: string, known: boolean) => void;
  onPlay: (clips: KanaClipSpec[]) => void;
  onStop: () => void;
}) {
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [session, setSession] = useState<KanaSession>(() => createKanaSession(data, byId, progress, config));
  const [feedback, setFeedback] = useState<KanaFeedback>({ text: "", tone: "info" });
  const [wrongPick, setWrongPick] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");

  const start = () => {
    onStop();
    setSession(createKanaSession(data, byId, progressRef.current, config));
    setFeedback({ text: "", tone: "info" });
    setWrongPick(null);
    setAnswer("");
  };

  // 设置变更或外部请求时重新开一轮。
  useEffect(start, [config, restartNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const item = currentKanaItem(session);
  const mode = config.mode;

  const playItem = (target: KanaItem) => onPlay([{ key: target.id, label: "题目读音", highlight: null }]);
  const playQuestion = () => {
    if (!item || session.completed) return;
    if (session.wordQuestion) onPlay([{ key: `word-${item.id}`, label: "题目词语读音", highlight: null }]);
    else playItem(item);
  };

  const finishAnswer = (correct: boolean, answerText: string) => {
    if (!item || session.answered) return;
    onRecord(item.id, correct);
    const extra = mode === "confusion" ? session.confusion?.hint || "" : kanaEquivalentNote(item);
    setFeedback({
      text: `${correct ? "答对了。" : "这次没记准，已加入待复习。"} ${answerText} ${item.hint}${extra ? ` ${extra}` : ""}`,
      tone: correct ? "success" : "error",
    });
    setSession((current) => ({
      ...current,
      answered: true,
      attempts: current.attempts + 1,
      correct: current.correct + (correct ? 1 : 0),
    }));
  };

  const next = (selfKnownDelta = 0) => {
    onStop();
    setWrongPick(null);
    setAnswer("");
    if (session.completed) {
      start();
      return;
    }
    const advanced = advanceKanaSession(data, session, { selfKnownDelta });
    setSession(advanced);
    setFeedback(
      advanced.completed
        ? { text: "可以保留当前范围再练，也可以换一种练习方式。", tone: "info" }
        : { text: "", tone: "info" },
    );
  };

  const rateFlash = (known: boolean) => {
    if (!item) return;
    onSelf(item.id, known);
    next(known ? 1 : 0);
  };

  const revealFlash = () => {
    if (!item) return;
    setSession((current) => ({ ...current, flashRevealed: true }));
    playItem(item);
  };

  const submitRecall = (event: FormEvent) => {
    event.preventDefault();
    if (!item || session.answered) return;
    const value = normalizeKanaAnswer(answer);
    if (!value) return;
    const accepted = kanaAcceptedAnswers(item);
    const others = accepted.filter((text) => text !== normalizeKanaAnswer(item.romaji));
    finishAnswer(
      accepted.includes(value),
      `${item.hiragana}／${item.katakana} 读作 ${item.romaji}。${accepted.length > 1 ? `本练习也接受 ${others.join("、")}。` : ""}`,
    );
  };

  const choosePair = (id: string, side: "left" | "right") => {
    if (session.matched.includes(id)) return;
    const nextSide = session[side] === id ? null : id;
    const left = side === "left" ? nextSide : session.left;
    const right = side === "right" ? nextSide : session.right;
    if (!left || !right) {
      setSession({ ...session, left, right, pairErrors: [] });
      return;
    }
    const correct = left === right;
    const target = byId.get(left);
    if (!target) return;
    onRecord(target.id, correct);
    if (correct) {
      setFeedback({ text: `${target.hiragana} ↔ ${target.katakana}，读作 ${target.romaji}。配对正确。`, tone: "success" });
      playItem(target);
    } else {
      setFeedback({
        text: `还没有配对成功。${target.hiragana} 对应 ${target.katakana}，读作 ${target.romaji}；看清后再选一次。`,
        tone: "error",
      });
    }
    setSession({
      ...session,
      attempts: session.attempts + 1,
      correct: session.correct + (correct ? 1 : 0),
      matched: correct ? [...session.matched, target.id] : session.matched,
      pairErrors: correct ? [] : [`left:${left}`, `right:${right}`],
      left: null,
      right: null,
    });
  };

  const finishPairs = () => {
    onStop();
    setSession({ ...session, completed: true });
    setFeedback({ text: "可以保留当前范围再练，也可以换一种练习方式。", tone: "info" });
  };

  const pairsDone = mode === "pairs" && session.pairs.length > 0 && session.matched.length === session.pairs.length;
  const showNext = session.completed || session.answered || pairsDone;
  const nextLabel = session.completed
    ? "再练一轮 →"
    : pairsDone || session.index === session.queue.length - 1
      ? "查看本轮结果 →"
      : "下一题 →";
  const showReplay =
    !session.completed && mode !== "pairs" && Boolean(item) && (session.answered || (mode === "flash" && session.flashRevealed));

  let meta = "";
  if (!session.pool.length) meta = "当前范围没有待练假名";
  else if (session.completed) meta = "本轮完成";
  else if (mode === "pairs") meta = `已配对 ${session.matched.length} / ${session.pairs.length} · 左平假名，右片假名`;
  else meta = `第 ${session.index + 1} / ${session.queue.length} 题${mode === "flash" ? " · 自评回想" : ` · 已答对 ${session.correct} 题`}`;

  const otherScript = session.questionScript === "hiragana" ? "katakana" : "hiragana";
  const optionScript = session.confusion ? session.confusion.script : session.questionScript;

  return (
    <div className="jpt-practice-layout">
      <KanaPracticeSide data={data} config={config} onConfig={onConfig} onRestart={start} />
      <div className="jpt-practice-stage">
        <div className="jpt-practice-head">
          <h3>{KANA_MODE_TITLE[mode]}</h3>
          <p className="jpt-muted">{meta}</p>
        </div>
        <div className="jpt-practice-card">
          {!session.pool.length ? (
            <>
              <p className="jpt-prompt">这个范围暂时没有待复习的假名。可以取消“只练待复习”，或选择更大的范围。</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onConfig({ reviewOnly: false })}>
                练习当前范围的全部假名
              </button>
            </>
          ) : session.completed ? (
            <div className="jpt-result">
              <p className="eyebrow">完成一次回想，就是一次巩固</p>
              <h4>
                {mode === "flash"
                  ? `已复习 ${session.queue.length} 张卡片`
                  : mode === "pairs"
                    ? `完成 ${session.pairs.length} 对平片配对`
                    : `答对 ${session.correct} / ${session.queue.length} 题`}
              </h4>
              <p>
                {mode === "flash"
                  ? `你自评记住了 ${session.selfKnown} 张。接下来可以换成听音题，看看脱离字形后还能不能认出。`
                  : "把刚才没记准的假名再看一遍，听读后遮住提示回想。连续答对两次后，会从待复习中移出。"}
              </p>
            </div>
          ) : mode === "pairs" ? (
            <>
              <p className="jpt-prompt">左、右各选一个，把同一个音的两种写法配起来。</p>
              <div className="jpt-pair-grid">
                {(["left", "right"] as const).map((side) => (
                  <div key={side} className="jpt-pair-col" aria-label={side === "left" ? "平假名" : "片假名"}>
                    {(side === "left" ? session.pairs : session.rightPairs).map((pair) => {
                      const matched = session.matched.includes(pair.id);
                      const selected = session[side] === pair.id;
                      const wrong = session.pairErrors.includes(`${side}:${pair.id}`);
                      return (
                        <button
                          key={pair.id}
                          type="button"
                          lang="ja"
                          className={matched ? "is-matched" : selected ? "is-selected" : wrong ? "is-wrong" : ""}
                          aria-pressed={selected}
                          disabled={matched}
                          onClick={() => choosePair(pair.id, side)}
                        >
                          {side === "left" ? pair.hiragana : pair.katakana}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          ) : item && mode === "flash" ? (
            <>
              <p className="jpt-prompt">先试着读出来，再看背面。</p>
              <div className="jpt-glyph" lang="ja">
                {kanaGlyph(item, session.questionScript)}
              </div>
              {session.flashRevealed ? (
                <div className="jpt-flash-back">
                  <p className="jpt-flash-reading">
                    {item.romaji} <span lang="ja">· {kanaGlyph(item, otherScript)}</span>
                  </p>
                  <p>{item.hint}</p>
                  <p lang="ja">
                    {item.word.japanese} · {item.word.reading}
                  </p>
                  <p>{item.word.chinese}</p>
                  <div className="jpt-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => rateFlash(false)}>
                      还要再记
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => rateFlash(true)}>
                      我记住了
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-primary" onClick={revealFlash}>
                  翻面，核对读音
                </button>
              )}
            </>
          ) : item && mode === "recall" ? (
            <>
              <p className="jpt-prompt">这个假名怎么读？用罗马字写出来。</p>
              <div className="jpt-glyph" lang="ja">
                {kanaGlyph(item, session.questionScript)}
              </div>
              <form className="jpt-recall" onSubmit={submitRecall}>
                <input
                  className="jpt-input"
                  type="text"
                  aria-label="输入罗马字读音"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="例如：shi"
                  required
                  value={answer}
                  disabled={session.answered}
                  onChange={(event) => setAnswer(event.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={session.answered}>
                  核对答案
                </button>
              </form>
              <p className="jpt-muted">可用常见输入写法，例如 shi／si、chi／ti、tsu／tu。</p>
            </>
          ) : item && session.options.length < 2 ? (
            <p className="jpt-prompt">
              这一行只有一个可区分的读音，暂时不能出听辨题。请选择“所有行”，或用卡片和读音回忆练习。
            </p>
          ) : item ? (
            <>
              <p className="jpt-prompt">
                {session.wordQuestion
                  ? "这两个音听起来相同，要结合词语记拼写。空格里应该写哪个假名？"
                  : session.confusion
                    ? `看清细节，选出你听到的${optionScript === "katakana" ? "片" : "平"}假名。`
                    : "先点击播放，再选择对应的假名。"}
              </p>
              {session.wordQuestion && (
                <>
                  <p className="jpt-word-question">
                    <strong lang="ja">{item.word.japanese}</strong> · {item.word.chinese}
                  </p>
                  <div className="jpt-glyph" lang="ja">
                    {item.word.reading.replace(item.hiragana, "□")}
                  </div>
                </>
              )}
              <button type="button" className="btn btn-primary" onClick={playQuestion}>
                ▶ 播放{session.wordQuestion ? "整个词语" : "题目"}读音
              </button>
              <div className="jpt-options">
                {session.options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    lang="ja"
                    disabled={session.answered}
                    className={
                      session.answered && option.id === item.id ? "is-correct" : wrongPick === option.id ? "is-wrong" : ""
                    }
                    onClick={() => {
                      const correct = option.id === item.id;
                      if (!correct) setWrongPick(option.id);
                      finishAnswer(correct, `本题是 ${item.hiragana}／${item.katakana}，读作 ${item.romaji}。`);
                    }}
                  >
                    {kanaGlyph(option, optionScript)}
                  </button>
                ))}
              </div>
              <p className="jpt-muted">
                {session.confusion ? session.confusion.title : "同音假名不会同时作为选项。听不清时可以反复播放。"}
              </p>
            </>
          ) : null}
        </div>
        <div className={`jpt-feedback is-${feedback.tone}`} role="status" aria-live="polite">
          {feedback.text}
        </div>
        <div className="jpt-actions">
          {showNext && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => (pairsDone && !session.completed ? finishPairs() : next())}>
              {nextLabel}
            </button>
          )}
          {showReplay && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={playQuestion}>
              再听一次
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
