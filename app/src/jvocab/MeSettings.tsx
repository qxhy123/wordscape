import { Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "../ui/Toast";
import { LEVEL_NAMES, LEVELS, RETENTIONS } from "./data";
import { effectiveNewPerDay, planInfo, planNote, todayISO } from "./srs";
import { resetHints, updateSettings, useVocabState } from "./store";
import { showTour } from "./Tour";
import type { VocabSettings } from "./types";

function Row({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="jv-setting">
      <div className="jv-setting-label">
        <b>{title}</b>
        <small>{note}</small>
      </div>
      <div className="jv-setting-control">{children}</div>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="jv-toggle">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

function Seg<T extends string | number>({
  value,
  options,
  onPick,
  label,
}: {
  value: T;
  options: [T, string][];
  onPick: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={String(key)} type="button" className={value === key ? "is-on" : ""} aria-pressed={value === key} onClick={() => onPick(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

const TOGGLES: [keyof VocabSettings, string][] = [
  ["autoSpeak", "自动播放发音"],
  ["recallFirst", "复习时先回想"],
  ["uiSfx", "界面音效"],
  ["dailySplash", "每日功能导览"],
  ["autoNext", "答对后自动进入下一题"],
];

export function MeSettings({ counts }: { counts: Record<string, number> }) {
  const state = useVocabState();
  const s = state.settings;
  const plan = planInfo(state, counts);
  const locked = plan.active;
  const quota = effectiveNewPerDay(state, counts);
  const setDaily = (value: number) => updateSettings({ newPerDay: Math.max(1, Math.min(200, Math.round(value) || 1)) });

  return (
    <section className="panel jv-settings">
      <div className="panel-head">
        <h2 className="jv-h3">学习设置</h2>
        <span className="muted">自动保存</span>
      </div>
      <Row title="每日新词" note="每天可设 1–200 个新词，复习另计。">
        <div className="chips">
          {[5, 10, 20, 30].map((value) => (
            <button
              key={value}
              type="button"
              className={`chip-btn ${!locked && Number(s.newPerDay) === value ? "is-on" : ""}`}
              disabled={locked}
              onClick={() => setDaily(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <div className="jv-stepper">
          <button className="icon-btn" type="button" aria-label="每日新词减一" disabled={locked} onClick={() => setDaily(s.newPerDay - 1)}>
            <Minus size={16} />
          </button>
          <input
            type="number"
            min={1}
            max={200}
            step={1}
            value={locked ? quota : s.newPerDay}
            disabled={locked}
            aria-label="每天新词数量，1 到 200"
            onChange={(event) => setDaily(Number(event.target.value))}
          />
          <span className="muted">个 / 天</span>
          <button className="icon-btn" type="button" aria-label="每日新词加一" disabled={locked} onClick={() => setDaily(s.newPerDay + 1)}>
            <Plus size={16} />
          </button>
        </div>
      </Row>
      <Row title="考试日期" note="日期未定可以留空；目标级别与日期用于估算每日新词量。">
        <div className="jv-inline">
          <label className="jv-field">
            <span>考试日期</span>
            <input type="date" value={s.targetDate} min={todayISO()} onChange={(event) => updateSettings({ targetDate: event.target.value })} />
          </label>
          <label className="jv-field">
            <span>目标级别</span>
            <select className="jv-select" value={s.targetLevel} onChange={(event) => updateSettings({ targetLevel: event.target.value })}>
              <option value="">暂不设定</option>
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level} · {LEVEL_NAMES[level]}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn btn-ghost jv-btn-sm"
            type="button"
            onClick={() => {
              updateSettings({ targetLevel: "", targetDate: "", autoPlan: false });
              toast("已清除考试计划，恢复固定每日新词。", "ok");
            }}
          >
            暂不设置
          </button>
        </div>
        <Toggle label="自动安排每日新词" value={s.autoPlan} onChange={(v) => updateSettings({ autoPlan: v })} />
        <p className="jv-note">{planNote(state, counts)}</p>
      </Row>
      <Row title="学习起点" note="只影响之后安排的新词，已学词复习与当前这一轮保持不变。">
        <div className="jv-start-levels">
          {LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              className={`jv-start-level lv-${level} ${s.level === level ? "is-on" : ""}`}
              aria-pressed={s.level === level}
              onClick={() => {
                updateSettings({ level });
                toast(`学习起点已切换到 ${level}。`, "ok");
              }}
            >
              <b>{level}</b>
              <span>{LEVEL_NAMES[level]}</span>
            </button>
          ))}
        </div>
      </Row>
      <Row title="学习路线" note={s.route === "book" ? "按教材词条出处顺序推进。" : "按级别难度推进，先打牢当前级别。"}>
        <Seg
          label="学习路线"
          value={s.route}
          options={[
            ["level", "按难度"],
            ["book", "按话题"],
          ]}
          onPick={(route) => {
            updateSettings({ route });
            toast(route === "book" ? "学习路线：按教材顺序。" : "学习路线：按级别难度。", "ok");
          }}
        />
      </Row>
      <Row title="复习目标" note="数值越高，复习通常越频繁；默认 90%。">
        <Seg label="复习目标" value={s.retention} options={RETENTIONS.map((v) => [v, `${v}%`])} onPick={(retention) => updateSettings({ retention })} />
      </Row>
      <Row title="默认发音" note="使用词库音频或设备提供的日语语音。">
        <Seg
          label="默认发音"
          value={s.voice}
          options={[
            ["audio", "本地音频"],
            ["browser", "浏览器语音"],
          ]}
          onPick={(voice) => updateSettings({ voice })}
        />
      </Row>
      <Row title="插画风格" note="切换图鉴词卡的装饰风格。">
        <Seg
          label="插画风格"
          value={s.artStyle}
          options={[
            ["new", "新版"],
            ["classic", "经典"],
          ]}
          onPick={(artStyle) => {
            updateSettings({ artStyle });
            toast("图鉴卡片样式已切换。", "ok");
          }}
        />
      </Row>
      <Row title="功能导览" note="每日可选自动展示；也可随时手动重播。">
        <button className="btn btn-ghost jv-btn-sm" type="button" onClick={showTour}>
          再看一遍
        </button>
      </Row>
      <Row title="使用提示" note="重置后会清除今日导览记录，下次进入今日页重新显示。">
        <button
          className="btn btn-ghost jv-btn-sm"
          type="button"
          onClick={() => {
            resetHints(true);
            toast("使用提示已重置，下次进入今日页会再次显示。", "ok");
          }}
        >
          重新显示使用提示
        </button>
      </Row>
      <Row title="学习体验" note="发音速度作用于词条与例句的语音播放；每日功能导览可关闭；答题音效、先回想与自动前进作用于词汇学习会话。">
        <Seg
          label="朗读速度"
          value={s.rate}
          options={[0.7, 0.9, 1.1].map((v) => [v, `${v.toFixed(1)}×`])}
          onPick={(rate) => updateSettings({ rate })}
        />
        {TOGGLES.map(([key, label]) => (
          <Toggle key={key} label={label} value={Boolean(s[key])} onChange={(v) => updateSettings({ [key]: v })} />
        ))}
      </Row>
    </section>
  );
}
