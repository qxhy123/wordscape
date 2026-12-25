import { ListPlus, Play, RotateCcw } from "lucide-react";
import { useAtlas } from "../atlas/context";
import { go } from "../lib/router";
import { cue } from "../lib/sound";
import { buildSession } from "../store/session";
import { formatInterval, isMastered, preview, Rating, type Grade } from "../store/srs";
import { queueWord, resetWord, store, useStore } from "../store/store";
import { toast } from "./Toast";
import "../styles/word-study.css";

const RATINGS: [Grade, string][] = [
  [Rating.Easy, "轻松"],
  [Rating.Good, "记得"],
  [Rating.Hard, "勉强"],
  [Rating.Again, "遗忘"],
];

const fmtDate = (t?: number) => (t ? new Date(t).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }) : "—");

/** 词条页的学习状态：加入今日学习、现在自测 / 提前自测、重置本词进度，以及各评分档的下次间隔。 */
export function WordStudy({ id }: { id: string }) {
  const atlas = useAtlas();
  const card = useStore((s) => s.progress.cards[id]);
  const queued = useStore((s) => !!s.progress.queued?.includes(id));
  const retention = useStore((s) => s.settings.retention);
  const now = Date.now();

  const quiz = () => {
    const { progress, settings } = store.get();
    const session = buildSession(atlas, { ...progress, session: null }, settings, { ids: [id] });
    if (!session.steps.length) return toast("这个词暂时无法出题。", "warn");
    store.progress((p) => ({ ...p, session }));
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  const queue = () => {
    if (queueWord(id)) toast("已加入今日学习。", "ok");
    else toast("这个已在队列里，或还没到复习时间。");
  };

  const reset = () => {
    if (!confirm("重置这个词的学习进度？")) return;
    resetWord(id);
    toast("已重置。", "ok");
  };

  if (!card) {
    return (
      <section className="panel ws">
        <h2>学习状态</h2>
        <p className="muted">还没有学习记录。加入今日学习后，系统会按 FSRS-6 安排复习。</p>
        <div className="ws-actions">
          <button type="button" className="btn btn-primary" onClick={queue} disabled={queued}>
            <ListPlus size={17} /> {queued ? "已在今日学习中" : "加入今日学习"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={quiz}>
            <Play size={16} /> 现在自测
          </button>
        </div>
      </section>
    );
  }

  const due = card.due <= now;
  const status = isMastered(card) ? "已掌握" : due ? "待复习" : "学习中";
  const next = preview(card, now, retention);
  return (
    <section className="panel ws">
      <h2>学习状态</h2>
      <div className="ws-stats">
        <div>
          <b>{status}</b>
          <span>学习状态</span>
        </div>
        <div>
          <b>{due ? "现在" : `${formatInterval(card.due - now)}后`}</b>
          <span>下次复习</span>
        </div>
        <div>
          <b>{card.s < 1 ? "<1" : Math.round(card.s)} 天</b>
          <span>记忆稳定度</span>
        </div>
        <div>
          <b>{card.reps}</b>
          <span>复习次数</span>
        </div>
      </div>
      <p className="muted">
        难度 {card.d.toFixed(1)} / 10 · 遗忘 {card.lapses} 次 · 上次 {fmtDate(card.last)}
      </p>
      <div className="ws-preview">
        {RATINGS.map(([g, label]) => (
          <span key={g} className="ws-pill">
            <b>{label}</b>
            {formatInterval(next[g])}
          </span>
        ))}
      </div>
      <p className="muted">若现在作答，各档位的下次间隔。</p>
      <div className="ws-actions">
        <button type="button" className="btn btn-primary" onClick={quiz}>
          <Play size={16} /> {due ? "开始复习" : "提前自测"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={reset}>
          <RotateCcw size={16} /> 重置本词进度
        </button>
      </div>
    </section>
  );
}
