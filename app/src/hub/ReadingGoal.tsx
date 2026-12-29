// 今日 · 每日课文目标：按首页语言筛选分别配置，按本地当日课文完成时间戳统计。
import { Check, Pencil } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useCourseProgress } from "../course/progress";
import { todayStr, updateReaderState } from "../course/readerState";
import type { LangPref } from "./TodayHub";
import "../styles/reading-goal.css";
import { completedLessons } from "./stats";

const GOAL_OPTIONS = [0, 1, 2, 3, 5] as const;
type DailyGoal = (typeof GOAL_OPTIONS)[number];
const DEFAULT_GOAL: DailyGoal = 1;
const SCOPE_LABEL: Record<LangPref, string> = { all: "全部", en: "英语", ja: "日语" };
const GOAL_LABEL: Record<LangPref, string> = { all: "每日目标", en: "英语目标", ja: "日语目标" };

const isGoal = (v: unknown): v is DailyGoal =>
  typeof v === "number" && (GOAL_OPTIONS as readonly number[]).includes(v);

function saveGoal(lang: LangPref, goal: DailyGoal) {
  updateReaderState((s) => {
    const raw = s.readingGoals;
    const cur = raw && typeof raw === "object" ? (raw as Partial<Record<LangPref, DailyGoal>>) : {};
    s.readingGoals = { ...cur, [lang]: goal };
  });
}

/** 本地自然日的起止毫秒时间戳；无效日期键返回 null。 */
function dayBounds(dayKey: string): [number, number] | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return null;
  const [y, m, d] = dayKey.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  const start = date.getTime();
  const end = new Date(y, m - 1, d + 1).getTime();
  return Number.isFinite(start) && Number.isFinite(end) && start < end ? [start, end] : null;
}

/** 本地日期键，跨日后自动刷新。 */
function useLocalDay(): string {
  const [day, setDay] = useState(() => todayStr());
  useEffect(() => {
    let timer = 0;
    const sync = () => setDay(todayStr());
    const schedule = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      timer = window.setTimeout(
        () => {
          sync();
          schedule();
        },
        Math.max(1000, next - now.getTime() + 500),
      );
    };
    schedule();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return day;
}

export function ReadingGoal({ lang }: { lang: LangPref }) {
  const { reader } = useCourseProgress();
  const dayKey = useLocalDay();
  const id = useId();
  const panelId = `${id}-panel`;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DailyGoal>(DEFAULT_GOAL);
  const editRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLFormElement>(null);

  const saved = reader.readingGoals;
  const savedGoals =
    saved && typeof saved === "object" ? (saved as Partial<Record<LangPref, DailyGoal>>) : {};
  const stored = savedGoals[lang];
  const goal = isGoal(stored) ? stored : DEFAULT_GOAL;
  const count = useMemo(() => {
    const bounds = dayBounds(dayKey);
    if (!bounds) return 0;
    const [start, end] = bounds;
    let n = 0;
    for (const item of completedLessons(reader)) {
      if (lang !== "all" && item.lang !== lang) continue;
      // 0、NaN 等未知完成时间不计入今天。
      if (!Number.isFinite(item.at) || item.at <= 0) continue;
      if (item.at >= start && item.at < end) n += 1;
    }
    return n;
  }, [dayKey, lang, reader]);
  const achieved = goal > 0 && count >= goal;
  const exceeded = goal > 0 && count > goal;
  const overBy = exceeded ? count - goal : 0;
  const percent = goal > 0 ? Math.min(100, (count / goal) * 100) : 0;
  const progressText =
    goal === 0
      ? `不设目标，今日已完成 ${count} 课`
      : exceeded
        ? `今日已完成 ${count} 课，目标 ${goal} 课，超额 ${overBy} 课`
        : achieved
          ? `今日已完成 ${count} 课，目标 ${goal} 课，已达标`
          : `今日已完成 ${count} 课，目标 ${goal} 课，还差 ${goal - count} 课`;
  const stateClass =
    goal === 0
      ? " is-off"
      : exceeded
        ? " is-done is-over"
        : achieved
          ? " is-done"
          : "";

  useEffect(() => {
    setEditing(false);
  }, [lang]);

  useEffect(() => {
    if (!editing) return;
    const panel = panelRef.current;
    if (!panel) return;
    panel.querySelector<HTMLInputElement>("input:checked")?.focus({ preventScroll: true });
    const rect = panel.getBoundingClientRect();
    const topReserve = 76;
    const bottomReserve = 85;
    if (rect.top < topReserve || rect.bottom > window.innerHeight - bottomReserve) {
      panel.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }, [editing]);

  const closeEdit = (focusButton = false) => {
    setEditing(false);
    if (focusButton) requestAnimationFrame(() => editRef.current?.focus());
  };

  const openEdit = () => {
    setDraft(goal);
    setEditing(true);
  };

  const submit = () => {
    saveGoal(lang, draft);
    closeEdit(true);
  };

  return (
    <section className={`reading-goal${stateClass}`} aria-label="每日课文目标">
      <div className="reading-goal-row">
        <span className="reading-goal-label">{GOAL_LABEL[lang]}</span>
        <span className="reading-goal-count">
          {goal > 0 ? `今日 ${count}/${goal} 课` : `今日 ${count} 课`}
        </span>
        {exceeded ? (
          <span className="reading-goal-badge is-over" role="status">
            <Check size={11} aria-hidden="true" />
            超额 {overBy} 课
          </span>
        ) : achieved ? (
          <span className="reading-goal-badge" role="status">
            <Check size={11} aria-hidden="true" />
            已达标
          </span>
        ) : goal === 0 ? (
          <span className="reading-goal-off">不设目标</span>
        ) : null}
        <button
          ref={editRef}
          type="button"
          className="reading-goal-edit"
          aria-expanded={editing}
          aria-controls={editing ? panelId : undefined}
          aria-label={`修改${GOAL_LABEL[lang]}`}
          title={`修改${GOAL_LABEL[lang]}`}
          onClick={() => (editing ? closeEdit() : openEdit())}
        >
          <Pencil size={12} aria-hidden="true" />
          <span className="reading-goal-edit-text">修改</span>
        </button>
      </div>
      {goal > 0 && (
        <div
          className="reading-goal-track"
          role="progressbar"
          aria-label={`${GOAL_LABEL[lang]}进度`}
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuenow={Math.min(count, goal)}
          aria-valuetext={progressText}
        >
          <span className="reading-goal-fill" style={{ width: `${percent}%` }} />
        </div>
      )}
      {editing && (
        <form
          ref={panelRef}
          id={panelId}
          className="reading-goal-panel"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              closeEdit(true);
            }
          }}
        >
          <fieldset className="reading-goal-fieldset">
            <legend>每日课文目标 · {SCOPE_LABEL[lang]}</legend>
            <div className="reading-goal-options">
              {GOAL_OPTIONS.map((n) => (
                <label key={n} className={`reading-goal-option${draft === n ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name={`${id}-goal`}
                    value={n}
                    checked={draft === n}
                    onChange={() => setDraft(n)}
                  />
                  <span>{n === 0 ? "不设目标" : `${n} 课`}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="reading-goal-actions">
            <button type="submit" className="reading-goal-save">
              保存
            </button>
            <button type="button" className="reading-goal-cancel" onClick={() => closeEdit(true)}>
              取消
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
