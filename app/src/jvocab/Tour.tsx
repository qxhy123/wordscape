// 功能导览（原 showTour）：三步对话框；每日首次进入今日页自动展示（设置“每日功能导览”可关），“我的”页可重播。
import { ArrowRight, X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { todayISO } from "./srs";
import { getVocabState, markSplashShown, resetHints } from "./store";

const STEPS: [string, string][] = [
  ["今日学习", "今日页：检查新词与到期复习。"],
  ["词汇图鉴", "图鉴：搜索词条、按 JLPT 与教材筛选。"],
  ["复习与设置", "复习：可先回想、调整发音，并查看每日排期。"],
];

let step: number | null = null;
const subs = new Set<() => void>();
function setStep(next: number | null): void {
  step = next !== null && next >= STEPS.length ? null : next;
  subs.forEach((fn) => fn());
}

export function showTour(): void {
  setStep(0);
}

/** 今日页调用：开启“每日功能导览”且今天还没展示过时弹出。 */
export function maybeShowDailyTour(): void {
  const state = getVocabState();
  const today = todayISO();
  if (!state.settings.dailySplash || state.splash === today) return;
  markSplashShown(today);
  setStep(0);
}

export function TourHost() {
  const current = useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => step,
    () => step,
  );
  useEffect(() => {
    if (current === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);
  if (current === null) return null;
  const [title, body] = STEPS[current];
  const last = current === STEPS.length - 1;
  function close() {
    setStep(null);
    resetHints(false);
  }
  return (
    <div className="jv-tour-backdrop" onClick={close}>
      <section className="jv-tour" role="dialog" aria-modal="true" aria-labelledby="jv-tour-title" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn jv-tour-x" type="button" aria-label="关闭" onClick={close}>
          <X size={16} />
        </button>
        <p className="eyebrow">
          功能导览 · {current + 1}/{STEPS.length}
        </p>
        <h2 id="jv-tour-title" className="jv-h2">
          {title}
        </h2>
        <p className="muted">{body}</p>
        <div className="jv-tour-actions">
          <button className="btn btn-ghost jv-btn-sm" type="button" onClick={close}>
            关闭
          </button>
          <button className="btn btn-primary jv-btn-sm" type="button" onClick={() => (last ? close() : setStep(current + 1))}>
            {last ? "完成" : "下一步"} {!last && <ArrowRight size={14} />}
          </button>
        </div>
      </section>
    </div>
  );
}
