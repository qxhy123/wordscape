import { ArrowLeft, ArrowRight, Volume2 } from "lucide-react";
import { useEffect } from "react";
import { go } from "../lib/router";
import { toast } from "../ui/Toast";
import { LevelBadge, SpeakBtn, Thumb } from "./Bits";
import { jvHref, loadExamples, wordHref } from "./data";
import { speakExample, speakWord, stopSpeech } from "./audio";
import { useAsync } from "./hooks";
import {
  answerQuestion,
  completeIntro,
  currentQuestion,
  exitSession,
  nextQuestion,
  revealAnswer,
  startSession,
  useSession,
  type SessionState,
} from "./session";
import { streakDays } from "./srs";
import { getVocabState, useVocabState } from "./store";
import type { ImageIndex } from "./types";

function Top({ left, score, progress }: { left: React.ReactNode; score: string; progress?: number }) {
  return (
    <>
      <div className="jv-quiz-top">
        {left}
        <span className="jv-quiz-score">{score}</span>
      </div>
      {progress != null && (
        <div className="jv-progress">
          <i style={{ width: `${progress}%` }} />
        </div>
      )}
    </>
  );
}

function ExitBtn() {
  return (
    <button
      className="btn btn-ghost jv-btn-sm"
      type="button"
      onClick={() => {
        stopSpeech();
        exitSession();
        go({ page: "tool", tool: "jvocab", rest: [], params: {} });
      }}
    >
      <ArrowLeft size={14} /> 退出
    </button>
  );
}

function DoneCard({ session }: { session: SessionState }) {
  const state = useVocabState();
  const total = session.attempts || 1;
  const percent = Math.round((session.correct / total) * 100);
  return (
    <div className="jv-quiz">
      <Top left={<a className="btn btn-ghost jv-btn-sm" href={jvHref([])}><ArrowLeft size={14} /> 今日</a>} score={`${percent}%`} />
      <section className="jv-quiz-card jv-center">
        <p className="eyebrow" lang="ja">今日の学習 · 完了</p>
        <h1 className="jv-title" lang="ja">おつかれさま。</h1>
        <p className="lede jv-center-lede">
          这一组答对 {session.correct} / {session.attempts} 次。答错的词会在本轮再出现一次，重答后按新的结果排期。
        </p>
        <div className="jv-stats jv-stats-4">
          <div><span>答对</span><strong>{session.correct}</strong></div>
          <div><span>作答</span><strong>{session.attempts}</strong></div>
          <div><span>正确率</span><strong>{percent}%</strong></div>
          <div><span>当前连续</span><strong>{streakDays(state)} 天</strong></div>
        </div>
        <div className="jv-actions jv-center-actions">
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => startSession("daily").catch(() => toast("词库载入失败", "warn"))}
          >
            再来一组
          </button>
          <a className="btn btn-ghost" href={jvHref([])}>回到今日</a>
        </div>
      </section>
    </div>
  );
}

export function QuizView({ images }: { images: ImageIndex | null }) {
  const session = useSession();
  const examples = useAsync(() => loadExamples(), []);
  const step = session && !session.done ? session.steps[session.index] : undefined;
  const q = step?.kind === "quiz" ? currentQuestion() : null;
  const introWord = step?.kind === "intro" ? session?.words.get(step.id) : undefined;
  const answered = session?.answered ?? false;
  const stepKey = session ? `${session.index}/${step?.kind}` : "";

  // 自动朗读：先导卡与听音题进入时播放；答后自动进入下一题（与原站 afterRender 一致）。
  useEffect(() => {
    const settings = getVocabState().settings;
    let timer = 0;
    if (introWord && settings.autoSpeak) timer = window.setTimeout(() => void speakWord(introWord.id, introWord.reading), 220);
    else if (q?.type === "listen" && !answered) timer = window.setTimeout(() => void speakWord(q.word.id, q.word.reading), 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  useEffect(() => {
    if (!answered || !getVocabState().settings.autoNext || !session) return;
    const index = session.index;
    const timer = window.setTimeout(() => {
      if (session.answered && session.index === index) nextQuestion();
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [answered, session]);

  if (!session) {
    return (
      <section className="jv-head">
        <p className="eyebrow">Session</p>
        <h1 className="jv-title">还没有开始今天的会话</h1>
        <p className="lede">从今日页开始一组新词与复习，或者先去图鉴挑词。</p>
        <a className="btn btn-primary jv-mt" href={jvHref([])}>回到今日</a>
      </section>
    );
  }
  if (session.done) return <DoneCard session={session} />;
  const total = session.steps.length;
  const progress = Math.round((session.index / Math.max(1, total)) * 100);

  if (introWord) {
    const example = (examples.data?.[introWord.id] || [])[0];
    const source = example ? (example.k === 2 ? "表达库" : example.k === 1 ? "用词例句" : "课文原句") : "";
    return (
      <div className="jv-quiz">
        <Top left={<ExitBtn />} score={`${session.index + 1} / ${total}`} progress={progress} />
        <section className="jv-quiz-card jv-intro">
          <p className="jv-quiz-type">新词先导 · 先认识，再作答</p>
          <div className="jv-intro-head">
            <Thumb wordId={introWord.id} images={images} size="img" alt={`${introWord.word} 插画`} className="jv-intro-art" />
            <div>
              <h1 className="jv-intro-word" lang="ja">{introWord.word}</h1>
              <p className="jv-intro-reading" lang="ja">
                {introWord.reading} <span>{introWord.romaji}</span>
              </p>
            </div>
            <SpeakBtn className="btn btn-primary jv-btn-sm" label="朗读" onPlay={() => speakWord(introWord.id, introWord.reading)} />
          </div>
          <div className="jv-kicker">
            <LevelBadge level={introWord.level} />
            <span className="chip">{introWord.pos}</span>
            {introWord.books?.length ? <span className="chip">{introWord.books.join("、")}</span> : null}
          </div>
          <ol className="jv-meanings">
            {introWord.meanings.map((meaning, index) => (
              <li key={index}><span>{String(index + 1).padStart(2, "0")}</span>{meaning}</li>
            ))}
          </ol>
          {example && (
            <div className="jv-example">
              <div className="jv-example-top">
                <span>{source}</span>
                <SpeakBtn title="朗读例句" label="朗读" onPlay={() => speakExample(example.a, example.j)} />
              </div>
              <p className="jv-example-jp" lang="ja">{example.j}</p>
              <p className="jv-example-cn">{example.c}</p>
            </div>
          )}
          <div className="jv-actions">
            <button className="btn btn-primary" type="button" onClick={completeIntro}>
              记住了，开始作答 <ArrowRight size={16} />
            </button>
            <a className="btn btn-ghost" href={wordHref(introWord.id)}>看完整词卡</a>
          </div>
          <p className="jv-note">先看清读音和意思；下一步才作答，不计错。</p>
        </section>
      </div>
    );
  }

  if (!q) return <DoneCard session={session} />;
  const correct = session.selected === q.word.id;
  const typeLabel = q.recall
    ? "先回想 · 看释义回忆词形"
    : q.type === "meaning"
      ? "看词选义"
      : q.type === "reading"
        ? "看词选读音"
        : "听音选义";

  return (
    <div className="jv-quiz">
      <Top left={<ExitBtn />} score={`${session.index + 1} / ${total} · ${session.correct} 正解`} progress={progress} />
      <section className="jv-quiz-card">
        <p className="jv-quiz-type">{typeLabel}</p>
        {q.recall ? (
          <>
            <h2 className="jv-quiz-prompt" lang="ja">{q.recallRevealed ? q.word.word : "回忆这个词"}</h2>
            <p className="jv-quiz-reading" lang="ja">{q.recallRevealed ? q.word.reading : "看释义选择对应词形"}</p>
            <p className="jv-quiz-hint">{q.word.meanings.join("；")}</p>
          </>
        ) : q.type === "listen" ? (
          <>
            <h2 className="jv-quiz-prompt">?</h2>
            <p className="jv-quiz-hint">听发音，选择对应的中文释义</p>
            <div className="jv-center-actions">
              <button className="btn btn-primary" type="button" onClick={() => void speakWord(q.word.id, q.word.reading)}>
                <Volume2 size={16} /> 再听一次
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="jv-quiz-prompt" lang="ja">{q.word.word}</h2>
            {q.type === "meaning" ? (
              <p className="jv-quiz-reading" lang="ja">{q.word.reading}</p>
            ) : (
              <p className="jv-quiz-hint">选择正确的假名读音</p>
            )}
          </>
        )}
        {q.recall && !q.recallRevealed && !answered && (
          <div className="jv-center-actions">
            <button className="btn btn-ghost" type="button" onClick={revealAnswer}>显示答案</button>
          </div>
        )}
        <div className="jv-options">
          {q.options.map((option) => {
            let cls = "jv-option";
            if (answered) {
              if (option.id === q.word.id) cls += " is-correct";
              else if (option.id === session.selected) cls += " is-wrong";
            }
            return (
              <button
                key={option.id}
                type="button"
                className={cls}
                disabled={answered || (q.recall && !q.recallRevealed)}
                lang={q.type === "reading" ? "ja" : undefined}
                onClick={() => answerQuestion(option.id)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        {answered && (
          <div className={`jv-feedback ${correct ? "is-ok" : "is-bad"}`}>
            <div className="jv-feedback-body">
              <Thumb wordId={q.word.id} images={images} size="thumb" alt="" className="jv-feedback-art" />
              <div>
                <strong>{correct ? "正解" : "再记一次"}</strong>
                <p>
                  <span lang="ja">{q.word.word} · {q.word.reading}</span> · {q.word.meanings.join("；")}
                </p>
              </div>
            </div>
            <button className="btn btn-primary" type="button" onClick={nextQuestion}>
              继续 <ArrowRight size={16} />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
