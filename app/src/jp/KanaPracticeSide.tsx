/* 五十音练习侧栏：练习方式与题目范围。 */
import { KANA_MODES } from "./kanaModel";
import type { KanaPracticeConfig } from "./kanaSession";
import type { KanaData } from "./types";

export function KanaPracticeSide({
  data,
  config,
  onConfig,
  onRestart,
}: {
  data: KanaData;
  config: KanaPracticeConfig;
  onConfig: (patch: Partial<KanaPracticeConfig>) => void;
  onRestart: () => void;
}) {
  const mode = config.mode;
  const rowGroups = data.groups.filter((group) => config.group === "all" || group.id === config.group);
  return (
    <aside className="jpt-practice-side">
      <h3>选择练习</h3>
      <div className="jpt-mode-list" role="group" aria-label="练习方式">
        {KANA_MODES.map((option) => (
          <button
            key={option.id}
            type="button"
            className={mode === option.id ? "is-on" : ""}
            aria-pressed={mode === option.id}
            onClick={() => onConfig({ mode: option.id })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="jpt-field">
        <span>题目范围</span>
        <select
          className="jpt-select"
          value={config.group}
          disabled={mode === "confusion"}
          onChange={(event) => onConfig({ group: event.target.value, rowKey: "all" })}
        >
          {data.groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.title}
            </option>
          ))}
          <option value="all">全部假名</option>
        </select>
      </label>
      <label className="jpt-field">
        <span>集中练一行</span>
        <select
          className="jpt-select"
          value={config.rowKey}
          disabled={mode === "confusion"}
          onChange={(event) => onConfig({ rowKey: event.target.value })}
        >
          <option value="all">所有行</option>
          {rowGroups.flatMap((group) =>
            group.rows.map((row, index) => (
              <option key={`${group.id}:${index}`} value={`${group.id}:${index}`}>
                {rowGroups.length > 1 ? `${group.title} · ` : ""}
                {row.label}
              </option>
            )),
          )}
        </select>
      </label>
      <label className="jpt-field">
        <span>题目字形</span>
        <select
          className="jpt-select"
          value={config.script}
          disabled={mode === "pairs" || mode === "confusion"}
          onChange={(event) => onConfig({ script: event.target.value as KanaPracticeConfig["script"] })}
        >
          <option value="hiragana">平假名</option>
          <option value="katakana">片假名</option>
          <option value="mixed">平片混合</option>
        </select>
      </label>
      {mode === "confusion" && (
        <label className="jpt-field">
          <span>易混组合</span>
          <select className="jpt-select" value={config.confusionId} onChange={(event) => onConfig({ confusionId: event.target.value })}>
            {data.confusions.map((group) => (
              <option key={group.id} value={group.id}>
                {group.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="jpt-check">
        <input type="checkbox" checked={config.reviewOnly} onChange={(event) => onConfig({ reviewOnly: event.target.checked })} /> 只练待复习
      </label>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onRestart}>
        按当前设置重新开始
      </button>
    </aside>
  );
}
