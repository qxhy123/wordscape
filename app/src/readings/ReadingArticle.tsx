import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { useAtlas } from "../atlas/context";
import { href, openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { useStore } from "../store/store";
import {
  readingCefrName,
  readingMinutes,
  readingParts,
  type ReadingArticle as Article,
  type ReadingItem,
  type ReadingQuestion,
} from "./data";
import {
  FONT_SIZES,
  markReadingRead,
  recordReadingQuiz,
  setReadingSettings,
  useReadingProgress,
  type FontSize,
} from "./store";

const QUIZ_TEXT = { T: "TRUE", F: "FALSE", NG: "NOT GIVEN" } as const;
const QUIZ_HINT = { T: "正确", F: "错误", NG: "未提及" } as const;
type Choice = keyof typeof QUIZ_TEXT;

const articleHref = (id: string) => href({ page: "tool", tool: "readings", rest: id ? [id] : [], params: {} });

export function ReadingArticle({
  article,
  item,
  items,
}: {
  article: Article;
  item: ReadingItem;
  items: ReadingItem[];
}) {
  const atlas = useAtlas();
  const progress = useReadingProgress();
  const cards = useStore((s) => s.progress.cards);
  const sfx = useStore((s) => s.settings.sfx);
  const { bilingual, size } = progress.settings;
  const questions: ReadingQuestion[] = Array.isArray(article.q) ? article.q : [];
  const ids = article.ids || [];
  const [picks, setPicks] = useState<Record<number, Choice>>({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);

  useEffect(() => {
    markReadingRead(article.id);
    setPicks({});
    setSubmitted(false);
    setScore(0);
  }, [article.id]);

  const topicName = atlas.topics.find(([k]) => k === article.topic)?.[1] ?? article.topic;
  const pickedCount = Object.keys(picks).length;
  const ready = pickedCount === questions.length && questions.length > 0;
  const previous = progress.quizzes[article.id];
  const next = items[(item.index + 1) % items.length];

  const submit = () => {
    if (submitted || !ready) return;
    let correct = 0;
    for (let i = 0; i < questions.length; i++) {
      if (picks[i] === questions[i].a) correct++;
    }
    setScore(correct);
    setSubmitted(true);
    recordReadingQuiz(article.id, correct, questions.length);
    if (sfx) void cue(correct === questions.length ? "correct" : "wrong");
  };

  const retry = () => {
    setPicks({});
    setSubmitted(false);
    setScore(0);
  };

  const stepFont = (step: number) => {
    const current = FONT_SIZES.indexOf(size);
    const index = Math.max(0, Math.min(FONT_SIZES.length - 1, (current < 0 ? 1 : current) + step));
    if (FONT_SIZES[index] !== size) setReadingSettings({ size: FONT_SIZES[index] as FontSize });
  };

  return (
    <section className="page rd-page rd-article-page">
      <div className="rd-article-top">
        <a href={articleHref("")}>
          <ArrowLeft size={14} aria-hidden="true" /> 书房
        </a>
        <span>
          第 {item.index + 1} 篇 / {items.length}
        </span>
      </div>
      <article
        className={`rd-article ${bilingual ? "is-bilingual" : ""}`}
        style={{ ["--rd-scale" as string]: size / 100 }}
      >
        <header className="rd-article-head">
          <div className="rd-kicker">
            <span>词光短文</span>
            <span>NO. {String(item.index + 1).padStart(3, "0")}</span>
          </div>
          <h1>{article.title}</h1>
          <p className="rd-subtitle">{article.titleZh}</p>
          <div className="rd-meta">
            <span>{topicName}</span>
            <span>{readingCefrName(article.cefr)}</span>
            <span>约 {readingMinutes(article)} 分钟</span>
            <span>{ids.length} 个重点词</span>
          </div>
          <div className="rd-key-head">
            <span>重点词</span>
            <span>
              已学 <b>{ids.filter((id) => cards[id]).length}</b> / {ids.length}
            </span>
          </div>
          <div className="rd-key-row">
            {ids.map((id) => {
              const ref = atlas.byId.get(id);
              const word = ref?.word ?? id;
              const learned = Boolean(cards[id]);
              return (
                <button
                  key={id}
                  type="button"
                  className={`rd-key ${learned ? "is-learned" : ""}`}
                  title={ref?.zh ? `${word} · ${ref.zh}` : word}
                  onClick={() => openWord(id)}
                >
                  <span className="rd-key-dot" aria-hidden="true" />
                  <span>{word}</span>
                </button>
              );
            })}
          </div>
          <div className="rd-controls">
            <button
              type="button"
              className={`rd-toggle ${bilingual ? "is-on" : ""}`}
              aria-pressed={bilingual}
              onClick={() => setReadingSettings({ bilingual: !bilingual })}
            >
              <span className="rd-toggle-mark" aria-hidden="true">
                文
              </span>
              中英对照
            </button>
            <div className="rd-font" aria-label="正文字号">
              <button type="button" onClick={() => stepFont(-1)} aria-label="缩小字号">
                字−
              </button>
              <span>{size}%</span>
              <button type="button" onClick={() => stepFont(1)} aria-label="放大字号">
                字＋
              </button>
            </div>
          </div>
        </header>

        <div className="rd-body">
          {(article.paras || []).map((paragraph, i) => (
            <div className="rd-para" key={i}>
              <p className="rd-en">
                {readingParts(paragraph).map((part, j) => {
                  if (part.kind === "text") return part.text;
                  const ref = atlas.byId.get(part.id);
                  if (!ref) return part.surface;
                  const title = ref.zh ? `${ref.word} · ${ref.zh}` : ref.word;
                  return (
                    <button
                      key={j}
                      type="button"
                      className="rd-word"
                      title={title}
                      aria-label={`查看 ${ref.word} 的词卡`}
                      onClick={() => openWord(part.id)}
                    >
                      {part.surface}
                    </button>
                  );
                })}
              </p>
              <p className="rd-zh">{(article.zh || [])[i] || ""}</p>
            </div>
          ))}
        </div>

        {questions.length > 0 && (
          <section className="rd-quiz">
            <div className="rd-quiz-head">
              <div>
                <p className="eyebrow">COMPREHENSION</p>
                <h2>检查理解</h2>
              </div>
              <div className="rd-quiz-score">
                <b>
                  {submitted
                    ? `本次正确 ${score} / ${questions.length}`
                    : `已选 ${pickedCount} / ${questions.length}`}
                </b>
                <span>
                  {previous
                    ? `历史最佳 ${previous.best} / ${previous.total}`
                    : "全部选完后统一核对答案"}
                </span>
              </div>
            </div>
            <div className="rd-q-list">
              {questions.map((question, position) => {
                const pick = picks[position];
                const right = submitted && pick === question.a;
                return (
                  <div
                    key={position}
                    className={`rd-q ${submitted ? (right ? "is-right" : "is-wrong") : ""}`}
                  >
                    <div className="rd-q-top">
                      <b>{String(position + 1).padStart(2, "0")}</b>
                      <p>{question.s}</p>
                    </div>
                    <div className="rd-q-options" role="group" aria-label={`第 ${position + 1} 题`}>
                      {(Object.keys(QUIZ_TEXT) as Choice[]).map((key) => {
                        const classes = ["rd-answer"];
                        if (!submitted && pick === key) classes.push("is-selected");
                        if (submitted && key === question.a) classes.push("is-correct");
                        else if (submitted && pick === key) classes.push("is-wrong");
                        return (
                          <button
                            key={key}
                            type="button"
                            className={classes.join(" ")}
                            disabled={submitted}
                            aria-pressed={!submitted && pick === key}
                            onClick={() => setPicks((cur) => ({ ...cur, [position]: key }))}
                          >
                            {QUIZ_TEXT[key]}
                            <span>{QUIZ_HINT[key]}</span>
                          </button>
                        );
                      })}
                    </div>
                    {submitted && question.why && <p className="rd-q-why">{question.why}</p>}
                  </div>
                );
              })}
            </div>
            <div className="rd-quiz-actions">
              {!submitted ? (
                <button type="button" className="btn btn-primary rd-quiz-submit" disabled={!ready} onClick={submit}>
                  {ready ? "提交并核对全部答案" : `请先完成全部 ${questions.length} 题（已选 ${pickedCount}/${questions.length}）`}
                </button>
              ) : (
                <button type="button" className="btn btn-ghost rd-quiz-retry" onClick={retry}>
                  再测一遍
                </button>
              )}
            </div>
          </section>
        )}
      </article>

      {next && next.id !== article.id ? (
        <a className="rd-next" href={articleHref(next.id)}>
          <span className="eyebrow">下一篇 · NO. {String(next.index + 1).padStart(3, "0")}</span>
          <strong>{next.title}</strong>
          <em>
            {next.titleZh} · {atlas.topics.find(([k]) => k === next.topic)?.[1] ?? next.topic} ·{" "}
            {readingCefrName(next.cefr)}
          </em>
        </a>
      ) : (
        <a className="rd-next" href={articleHref("")}>
          <span className="eyebrow">读完这一篇</span>
          <strong>回到书房</strong>
          <em>继续挑一篇短文</em>
        </a>
      )}
    </section>
  );
}
