/* 课文汉字词语复习记录。 */
import { useEffect, useRef, useState } from "react";
import type { KanjiIndex } from "./kanjiModel";
import type { KanjiProgress } from "./kanjiProgress";
import type { KanjiWord } from "./types";

export function KanjiProgressPanel({
  index,
  progress,
  storageOK,
  onReview,
  onReset,
}: {
  index: KanjiIndex;
  progress: KanjiProgress;
  storageOK: boolean;
  onReview: (word: KanjiWord) => void;
  onReset: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const records = Object.entries(progress).filter(([id]) => index.byWord.has(id));
  const practiced = records.filter(([, r]) => r.right + r.wrong + r.selfKnown + r.selfMisses > 0).length;
  const known = records.filter(([, r]) => r.streak >= 2).length;
  const due = records.filter(([, r]) => r.due).map(([id]) => index.byWord.get(id) as KanjiWord);
  const percentage = practiced ? Math.round((known / practiced) * 100) : 0;

  const reset = () => {
    if (!armed) {
      setArmed(true);
      timer.current = window.setTimeout(() => setArmed(false), 10000);
      return;
    }
    window.clearTimeout(timer.current);
    setArmed(false);
    onReset();
  };

  return (
    <section className="jpt-progress" aria-labelledby="kanji-progress-heading">
      <div className="jpt-progress-head">
        <h3 id="kanji-progress-heading">你的词语复习记录</h3>
        <button type="button" className={`btn btn-sm ${armed ? "btn-terra" : "btn-ghost"}`} onClick={reset}>
          {armed ? "再次点击，清空汉字词语记录" : "清空汉字词语记录"}
        </button>
      </div>
      <div className="jpt-stats">
        <div>
          <strong>{practiced}</strong>
          <span>练过的词</span>
        </div>
        <div>
          <strong>{known}</strong>
          <span>客观题连续答对两次</span>
        </div>
        <div>
          <strong>{due.length}</strong>
          <span>待复习的词</span>
        </div>
      </div>
      <div
        className="jpt-track"
        role="progressbar"
        aria-label="已练词语中连续答对两次的比例"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentage}
        aria-valuetext={`${practiced} 个已练词语中，${known} 个连续答对两次`}
      >
        <span style={{ width: `${percentage}%` }} />
      </div>
      <p className="jpt-muted">
        按完整词语记录；答对一个词不代表掌握其中每个字的全部读法。回想卡片记录自评，连续答对统计来自客观题。
      </p>
      <p className="jpt-muted">
        {storageOK
          ? "记录只保存在当前浏览器，与五十音和六册课程的记录分开。"
          : "当前浏览器无法保存记录；仍可继续练习，关闭页面后本轮记录可能丢失。"}
      </p>
      <div className="jpt-review-list">
        {due.length ? (
          <>
            {due.slice(0, 30).map((word) => (
              <button key={word.id} type="button" className="chip-btn" onClick={() => onReview(word)}>
                <span lang="ja">{word.expression}</span> <span className="jpt-muted" lang="ja">{word.reading}</span>
              </button>
            ))}
            {due.length > 30 && <span className="jpt-muted">还有 {due.length - 30} 个；可勾选“只练待复习”。</span>}
          </>
        ) : (
          <p className="jpt-muted">还没有待复习的词。</p>
        )}
      </div>
    </section>
  );
}
