/* 五十音复习记录：统计、进度条、待复习列表与清空。 */
import { useState } from "react";
import type { KanaProgress } from "./kanaModel";
import type { KanaItem } from "./types";

export function KanaProgressPanel({
  items,
  progress,
  storageOK,
  onReview,
  onReset,
}: {
  items: KanaItem[];
  progress: KanaProgress;
  storageOK: boolean;
  onReview: (item: KanaItem) => void;
  onReset: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const records = Object.values(progress);
  const known = records.filter((record) => record.streak >= 2).length;
  const right = records.reduce((total, record) => total + record.right, 0);
  const wrong = records.reduce((total, record) => total + record.wrong, 0);
  const due = items.filter((item) => progress[item.id]?.due);
  const total = items.length || 1;

  return (
    <section className="jpt-progress" aria-labelledby="kana-progress-heading">
      <div className="jpt-progress-head">
        <h3 id="kana-progress-heading">你的复习记录</h3>
        <button
          type="button"
          className={`btn btn-sm ${armed ? "btn-terra" : "btn-ghost"}`}
          onBlur={() => setArmed(false)}
          onClick={() => {
            if (!armed) {
              setArmed(true);
              return;
            }
            setArmed(false);
            onReset();
          }}
        >
          {armed ? "再次点击，确认清空五十音记录" : "清空五十音记录"}
        </button>
      </div>
      <div className="jpt-stats">
        <div>
          <strong>
            {known}
            <small> / {items.length}</small>
          </strong>
          <span>连续答对两次</span>
        </div>
        <div>
          <strong>{right + wrong}</strong>
          <span>客观题作答</span>
        </div>
        <div>
          <strong>{right + wrong ? `${Math.round((right / (right + wrong)) * 100)}%` : "—"}</strong>
          <span>累计正确率</span>
        </div>
        <div>
          <strong>{due.length}</strong>
          <span>待复习假名</span>
        </div>
      </div>
      <div
        className="jpt-track"
        role="progressbar"
        aria-label="连续答对两次的假名"
        aria-valuemin={0}
        aria-valuemax={items.length}
        aria-valuenow={known}
      >
        <span style={{ width: `${(known / total) * 100}%` }} />
      </div>
      <p className="jpt-muted">熟练数按客观题连续答对两次统计；回想卡片只记录自评。记录保存在当前浏览器。</p>
      {!storageOK && (
        <p className="jpt-muted">浏览器暂时不能保存记录，本次仍可练习；关闭页面后记录可能无法保留。</p>
      )}
      <div className="jpt-review-list">
        {due.length ? (
          <>
            <p>下次重点看这 {due.length} 个：</p>
            {due.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip-btn"
                aria-label={`查看并听读${item.hiragana}`}
                onClick={() => onReview(item)}
              >
                <span lang="ja">
                  {item.hiragana}／{item.katakana}
                </span>{" "}
                · {item.romaji}
              </button>
            ))}
          </>
        ) : (
          <p className="jpt-muted">还没有待复习的假名。答错或在卡片中选择“还要再记”后，会在这里收集。</p>
        )}
      </div>
    </section>
  );
}
