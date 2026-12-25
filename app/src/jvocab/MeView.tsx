import { useRef } from "react";
import { toast } from "../ui/Toast";
import { MeSettings } from "./MeSettings";
import {
  addDays,
  dateLabel,
  familiarityAccuracy,
  firstTryAccuracy,
  heatmapData,
  learnedCount,
  streakDays,
  studyMinutes,
  todayISO,
} from "./srs";
import { exportPayload, importPayload, resetAll, resetProgress, useVocabState } from "./store";
import type { VocabMeta } from "./types";

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(area);
  if (!ok) throw new Error("copy failed");
}

export function MeView({ meta }: { meta: VocabMeta }) {
  const state = useVocabState();
  const fileRef = useRef<HTMLInputElement>(null);
  const firstTry = firstTryAccuracy(state);
  const heat = heatmapData(state);
  const forecast = Array.from({ length: 7 }, (_, index) => {
    const key = addDays(todayISO(), index);
    let count = 0;
    for (const card of Object.values(state.cards)) if (card.introduced && card.due === key) count += 1;
    return { key, count };
  });
  const forecastMax = Math.max(1, ...forecast.map((day) => day.count));
  const read = Object.values(state.reading).filter((entry) => entry?.read).length;

  const download = () => {
    const blob = new Blob([JSON.stringify(exportPayload(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `jp-vocab-${todayISO()}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("已导出学习数据。", "ok");
  };
  const importFile = (file: File) => {
    file.text().then((text) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      if (!parsed || typeof parsed !== "object" || !("cards" in parsed) || !parsed.cards) {
        toast("这个文件不是有效的词库备份。", "warn");
        return;
      }
      if (!window.confirm("导入会覆盖当前学习记录，继续吗？")) return;
      if (importPayload(parsed)) toast("学习数据已导入。", "ok");
    });
  };

  return (
    <div className="jv-me">
      <header className="jv-head">
        <p className="eyebrow">My Study</p>
        <h1 className="jv-title">我的学习</h1>
        <p className="lede">在一处管理每日计划、复习体验和本机学习数据。</p>
      </header>

      <section className="jv-stats jv-stats-5">
        <div><span>连续学习</span><strong>{streakDays(state)} 天</strong><small>连续有学习记录</small></div>
        <div><span>已学词条</span><strong>{learnedCount(state)}</strong><small>/ {meta.total} 词</small></div>
        <div><span>熟悉度</span><strong>{familiarityAccuracy(state)}%</strong><small>学习词条中间隔 ≥ 7 天</small></div>
        <div><span>首次正确率</span><strong>{firstTry == null ? "—" : `${firstTry}%`}</strong><small>首次作答统计</small></div>
        <div><span>学习时长</span><strong>{studyMinutes(state)} 分</strong><small>本机记录</small></div>
      </section>

      <div className="jv-columns">
        <section className="panel">
          <div className="panel-head">
            <h2 className="jv-h3">学习热力</h2>
            <span className="muted">过去 20 周</span>
          </div>
          <div className="jv-heatmap">
            {heat.map((day) => (
              <i key={day.key} className={`jv-heat ${day.level}`} title={`${day.key} · ${day.count} 次`} />
            ))}
          </div>
          <div className="jv-heat-legend muted">
            <span>少</span>
            <i className="jv-heat" />
            <i className="jv-heat l1" />
            <i className="jv-heat l2" />
            <i className="jv-heat l3" />
            <i className="jv-heat l4" />
            <span>多</span>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2 className="jv-h3">7 天复习预测</h2>
            <span className="muted">按到期日</span>
          </div>
          <div className="jv-forecast">
            {forecast.map((day) => (
              <div key={day.key} className="jv-forecast-row">
                <span>{dateLabel(day.key).replace(" 月 ", "/").replace(" 日", "")}</span>
                <i>
                  <b style={{ width: `${Math.round((day.count / forecastMax) * 100)}%` }} />
                </i>
                <em>{day.count}</em>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="jv-me-lower">
        <MeSettings counts={meta.counts} />
        <section className="panel jv-data">
          <div className="panel-head">
            <h2 className="jv-h3">学习数据</h2>
            <span className="muted">仅此浏览器</span>
          </div>
          <p className="muted">进度只写入本机 localStorage，不联网、不同步。换设备前先带走或导出备份；导入会覆盖当前数据。</p>
          <div className="jv-figures">
            <div><b>{learnedCount(state)}</b><span>已学词条</span></div>
            <div><b>{Object.keys(state.cards).length}</b><span>复习卡</span></div>
            <div><b>{read}</b><span>书房进度</span></div>
          </div>
          <div className="jv-data-actions">
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() =>
                copyText(JSON.stringify(exportPayload(), null, 2)).then(
                  () => toast("进度备份已复制到剪贴板，粘贴保存即可带走。", "ok"),
                  () => toast("当前浏览器不允许自动复制，请改用「导出备份」。", "warn"),
                )
              }
            >
              带走进度
            </button>
            <button className="btn btn-ghost" type="button" onClick={download}>导出备份</button>
            <button className="btn btn-ghost" type="button" onClick={() => fileRef.current?.click()}>导入备份</button>
            <button
              className="btn btn-ghost btn-danger"
              type="button"
              onClick={() => {
                if (!window.confirm("确定清空学习记录吗？设置会保留。")) return;
                resetProgress();
                toast("学习记录已清空。", "ok");
              }}
            >
              清空学习记录
            </button>
            <button
              className="btn btn-ghost btn-danger"
              type="button"
              onClick={() => {
                if (!window.confirm("确定恢复初始状态吗？学习记录和设置都会清除。")) return;
                resetAll();
                toast("已恢复初始状态。", "ok");
              }}
            >
              恢复初始状态
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) importFile(file);
              event.target.value = "";
            }}
          />
        </section>
      </div>
    </div>
  );
}
