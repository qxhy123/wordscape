import { Compass, Lightbulb } from "lucide-react";
import { useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import { AMBIENCE } from "../lib/sound";
import { resetHints } from "../store/hints";
import { bandLevel, CEFR_NAMES, planInfo } from "../store/plan";
import { store, useStore, type Settings } from "../store/store";
import { FeatureTour } from "./FeatureTour";
import { Field, Toggle } from "./SettingsField";
import { toast } from "./Toast";
import "../styles/study-settings.css";

const set = (patch: Partial<Settings>) => store.settings(patch);

const ROUTE_TEXT: [Settings["route"], string][] = [
  ["course", "按课文"],
  ["difficulty", "按难度"],
  ["topic", "按话题"],
];

/** 考试计划 + 学习路线：决定以后补充的新词数量与顺序。 */
export function PlanSettings() {
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);
  const progress = useStore((s) => s.progress);
  const plan = useMemo(() => planInfo(atlas, progress, settings), [atlas, progress, settings]);
  const note = !settings.autoPlan
    ? `当前按“每日新词”固定 ${settings.dailyNew} 个学习。开启自动安排后，会按考试日期把剩余新词分配到每天。`
    : !settings.examDate
      ? "已开启自动安排，但还没设置考试日期，暂时使用固定的每日新词数量。"
      : plan.expired
        ? "考试日期已过，暂时使用固定的每日新词数量。"
        : `目标 ${settings.targetBand.toFixed(1)} · 剩余 ${plan.remaining} 个可学新词 · 距考试约 ${plan.daysLeft} 天 · 每天 ${plan.quota} 个。`;
  const cap = CEFR_NAMES[bandLevel(settings.targetBand)];

  return (
    <>
      <Field label="考试计划" hint={`目标 ${settings.targetBand.toFixed(1)} 分 · 新词上限 ${cap}`}>
        <div className="plan-row">
          <label className="plan-date">
            <span>考试日期</span>
            <input
              type="date"
              value={settings.examDate}
              aria-label="考试日期"
              onChange={(e) => set({ examDate: /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : "" })}
            />
          </label>
          <button type="button" className="btn btn-ghost plan-small" disabled={!settings.examDate} onClick={() => set({ examDate: "" })}>
            暂不设置
          </button>
          <div className="plan-band" role="group" aria-label="目标分数">
            <button
              type="button"
              aria-label="目标分数减 0.5"
              onClick={() => set({ targetBand: Math.max(4, settings.targetBand - 0.5) })}
            >
              −
            </button>
            <b>{settings.targetBand.toFixed(1)}</b>
            <button
              type="button"
              aria-label="目标分数加 0.5"
              onClick={() => set({ targetBand: Math.min(9, settings.targetBand + 0.5) })}
            >
              ＋
            </button>
          </div>
        </div>
      </Field>
      <Toggle label="自动安排每日新词" on={settings.autoPlan} set={(v) => set({ autoPlan: v })} />
      <p className="muted plan-note">{note}</p>
      <Field label="学习路线" hint="只影响以后补充的新词：按课文顺序、按 CEFR 难度，或在各话题间轮换。">
        <div className="segmented">
          {ROUTE_TEXT.map(([k, l]) => (
            <button
              key={k}
              className={settings.route === k ? "is-on" : ""}
              onClick={() => {
                set({ route: k });
                toast(`学习路线：${l}，只影响以后补充的新词。`, "ok");
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </Field>
      <Toggle label="复习前先回忆" on={settings.recallFirst} set={(v) => set({ recallFirst: v })} />
    </>
  );
}

/** 插画风格、英文字体与环境声。 */
export function LookSettings() {
  const settings = useStore((s) => s.settings);
  return (
    <>
      <Field label="插画风格" hint="词卡与题目中的插画呈现">
        <div className="segmented">
          {(
            [
              ["new", "新版"],
              ["classic", "经典"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={settings.imageStyle === k ? "is-on" : ""} onClick={() => set({ imageStyle: k })}>
              {l}
            </button>
          ))}
        </div>
      </Field>
      <Field label="英文字体" hint="英文单词与词卡的字体">
        <div className="segmented">
          {(
            [
              ["serif", "衬线"],
              ["sans", "无衬线"],
              ["retro", "复古"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={settings.fontStyle === k ? "is-on" : ""} onClick={() => set({ fontStyle: k })}>
              {l}
            </button>
          ))}
        </div>
      </Field>
      <Field label="环境声" hint="学习时循环的低音量背景声">
        <div className="plan-row">
          <select
            className="plan-select"
            aria-label="环境声"
            value={settings.ambience}
            onChange={(e) => set({ ambience: e.target.value as Settings["ambience"] })}
          >
            <option value="off">关闭</option>
            {AMBIENCE.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <label className="plan-volume">
            <span>音量 {Math.round(settings.ambienceVolume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.ambienceVolume}
              disabled={settings.ambience === "off"}
              onChange={(e) => set({ ambienceVolume: Number(e.target.value) })}
            />
          </label>
        </div>
      </Field>
    </>
  );
}

/** 重新播放功能导览 / 重置用量提示。 */
export function GuideButtons() {
  const [touring, setTouring] = useState(false);
  return (
    <div className="data-actions plan-guides">
      <button type="button" className="btn btn-ghost" onClick={() => setTouring(true)}>
        <Compass size={17} /> 重新播放功能导览
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          resetHints();
          toast("用量提示已重置，各页面会再提示一次。", "ok");
        }}
      >
        <Lightbulb size={17} /> 重置用量提示
      </button>
      {touring && <FeatureTour onClose={() => setTouring(false)} />}
    </div>
  );
}
