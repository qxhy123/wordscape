import { ArrowRight, BookOpen, Cloud, FileSpreadsheet, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import {
  APP_NAME,
  ENV_ASSET_BASE,
  getCustomAssetBaseUrl,
  normalizeAssetBaseUrl,
  setCustomAssetBaseUrl,
} from "../config";
import type { BookId } from "../atlas/types";
import { useCourseProgress } from "../course/progress";
import { go } from "../lib/router";
import { exportAnkiCsv } from "../store/anki";
import { applySpellSetting } from "../store/session";
import { isMastered } from "../store/srs";
import { BackupBox, ContentSourceBox, SyncBox } from "../hub/MeData";
import { WeeklyReview } from "../hub/WeeklyReview";
import { clearKnown, dayKey, resetProgress, store, useStore, type Settings } from "../store/store";
import { levelClass } from "../ui/EntryView";
import { Heatmap } from "../ui/Heatmap";
import { Field, Toggle } from "../ui/SettingsField";
import { GuideButtons, LookSettings, PlanSettings } from "../ui/StudySettings";
import { hintOnce } from "../store/hints";
import { toast } from "../ui/Toast";
import "../styles/me-extras.css";
import "../styles/hub.css";
import { streakOf } from "./Today";

export function Me() {
  const atlas = useAtlas();
  const { progress, reader } = useCourseProgress();
  const settings = useStore((s) => s.settings);
  const saveError = useStore((s) => s.saveError);
  useEffect(() => hintOnce("me"), []);
  const [customDaily, setCustomDaily] = useState(() => String(settings.dailyNew));
  useEffect(() => {
    setCustomDaily(String(settings.dailyNew));
  }, [settings.dailyNew]);

  const [assetInput, setAssetInput] = useState(() => getCustomAssetBaseUrl());
  const [savedAssetBase, setSavedAssetBase] = useState(() => getCustomAssetBaseUrl());
  const [testingAsset, setTestingAsset] = useState(false);

  const saveAssetBase = async () => {
    const raw = assetInput.trim();
    if (!raw) {
      setCustomAssetBaseUrl("");
      setSavedAssetBase("");
      toast("已切回默认资源路径", "ok");
      return;
    }
    const clean = normalizeAssetBaseUrl(raw);
    if (!clean) {
      toast("请输入以 http:// 或 https:// 开头的完整地址", "warn");
      return;
    }
    setTestingAsset(true);
    try {
      const res = await fetch(`${clean}/data/lessons/b1.json`, { method: "HEAD" }).catch(() => null);
      const ct = res?.headers.get("content-type") || "";
      const reachable = Boolean(res && res.ok && !ct.includes("text/html"));
      setCustomAssetBaseUrl(clean);
      setSavedAssetBase(clean);
      setAssetInput(clean);
      if (reachable) {
        toast("外置资源源已保存并验证连通（可立即学习全四册与全部音频）", "ok");
      } else {
        toast("已保存资源源地址，但未能直接探测到 data/lessons/b1.json（请检查路径或 R2 CORS）", "warn");
      }
    } finally {
      setTestingAsset(false);
    }
  };

  const stats = useMemo(() => {
    const cards = Object.values(progress.cards);
    const days = Object.values(progress.days);
    const r = days.reduce((n, d) => n + d.r, 0);
    const c = days.reduce((n, d) => n + d.c, 0);
    const t = days.reduce((n, d) => n + d.t, 0);
    const forecast = Array.from({ length: 7 }, (_, i) => {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      end.setDate(end.getDate() + i);
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      return cards.filter((x) => (i === 0 ? x.due <= end.getTime() : x.due >= start.getTime() && x.due <= end.getTime())).length;
    });
    const lessons = progress.lessons ?? {};
    const doneLessons = atlas.units.reduce((n, u) => n + (lessons[u.id]?.status === "done" ? 1 : 0), 0);
    const totalListens = Object.values(lessons).reduce((sum, l) => sum + (l.listenCount ?? 0), 0);
    return {
      learned: cards.length,
      mastered: cards.filter(isMastered).length,
      reviews: r,
      accuracy: r ? Math.round((c / r) * 100) : 0,
      minutes: Math.round(t / 60),
      forecast,
      doneLessons,
      totalListens,
    };
  }, [atlas.units, progress]);

  const bookStats = useMemo(() => {
    const lessons = progress.lessons ?? {};
    return atlas.books.map((book) => {
      const units = atlas.unitsByBook.get(book.id) ?? [];
      let done = 0;
      let learning = 0;
      for (const u of units) {
        const lp = lessons[u.id];
        if (lp?.status === "done") done++;
        else if (lp?.status === "learning") learning++;
      }
      let vocabTotal = 0;
      let vocabMastered = 0;
      for (const w of atlas.words) {
        if (w.books?.includes(book.id) || w.cefr === book.id - 1) {
          vocabTotal++;
          const card = progress.cards[w.id];
          if (card && isMastered(card)) vocabMastered++;
        }
      }
      return {
        book,
        done,
        learning,
        totalUnits: units.length || book.unitCount,
        vocabTotal,
        vocabMastered,
      };
    });
  }, [atlas, progress]);

  const set = (patch: Partial<Settings>) => store.settings(patch);
  const downloadAnki = () => {
    const { csv, count } = exportAnkiCsv(atlas, progress);
    if (!count) return toast("还没有已学或收藏的词，先去学几个吧。", "warn");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `nce-atlas-anki-${dayKey()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`已导出 ${count} 个词（Anki CSV）`, "ok");
  };
  const maxF = Math.max(1, ...stats.forecast);

  return (
    <div className="page me">
      <header className="page-head">
        <p className="eyebrow">我的 · {APP_NAME}档案</p>
        <h1 className="display">你的新概念星空</h1>
      </header>

      <dl className="stat-strip">
        <div>
          <dt>连续学习</dt>
          <dd>
            {streakOf(progress.days, reader)}
            <small>天</small>
          </dd>
        </div>
        <div>
          <dt>已完成课文</dt>
          <dd>
            {stats.doneLessons}
            <small>/{atlas.units.length}</small>
          </dd>
        </div>
        <div>
          <dt>已点亮词汇</dt>
          <dd>{stats.learned.toLocaleString()}</dd>
        </div>
        <div>
          <dt>长期记住</dt>
          <dd>{stats.mastered.toLocaleString()}</dd>
        </div>
        <div>
          <dt>首次正确率</dt>
          <dd>
            {stats.accuracy}
            <small>%</small>
          </dd>
        </div>
        <div>
          <dt>学习时长</dt>
          <dd>
            {stats.minutes}
            <small>分钟</small>
          </dd>
        </div>
      </dl>

      <WeeklyReview />

      <section className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-head">
          <h3 className="eyebrow">
            <BookOpen size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            全四册课文进度 · 累计精听 {stats.totalListens} 遍
          </h3>
          <button type="button" className="link" onClick={() => go({ page: "books" })}>
            打开四册书架 <ArrowRight size={14} />
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 12,
          }}
        >
          {bookStats.map(({ book, done, learning, totalUnits, vocabMastered, vocabTotal }) => {
            const pct = totalUnits ? Math.round((done / totalUnits) * 100) : 0;
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => go({ page: "books", book: book.id })}
                style={{
                  textAlign: "left",
                  padding: "14px 16px",
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span className={`chip chip-level ${levelClass(atlas.cefr[book.id - 1])}`}>{book.title}</span>
                  <span style={{ fontSize: 12, color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
                </div>
                <div style={{ font: "600 15px/1.3 var(--serif)", color: "var(--ink)" }} lang="en">
                  {book.enTitle}
                </div>
                <div style={{ height: 6, borderRadius: 999, background: "var(--paper-2)", overflow: "hidden" }} aria-hidden="true">
                  <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: "var(--terra)" }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>
                  <span>
                    完成课文 <b style={{ color: "var(--ink)" }}>{done}</b>/{totalUnits}
                    {learning > 0 ? ` · 在学 ${learning}` : ""}
                  </span>
                  <span>
                    已掌握 <b style={{ color: "var(--ink)" }}>{vocabMastered}</b>/{vocabTotal}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel starlight-panel">
        <Heatmap days={progress.days} />
      </section>

      <div className="me-grid">
        <section className="panel">
          <h3 className="eyebrow">未来 7 天的复习量</h3>
          <ol className="forecast">
            {stats.forecast.map((n, i) => (
              <li key={i}>
                <span style={{ height: `${(n / maxF) * 100}%` }} />
                <b>{n}</b>
                <small>{i === 0 ? "今天" : i === 1 ? "明天" : `+${i}`}</small>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel settings">
          <h3 className="eyebrow">学习设置</h3>
          <Field label="当前主修册别" hint="决定首页默认推荐课文与打字练习的默认词源。">
            <div className="segmented">
              {([1, 2, 3, 4] as BookId[]).map((b) => (
                <button
                  key={b}
                  className={settings.activeBook === b ? "is-on" : ""}
                  onClick={() => set({ activeBook: b, startLevel: b - 1 })}
                >
                  {atlas.cefr[b - 1] ?? `第${b}册`}
                </button>
              ))}
            </div>
          </Field>
          <Field label="每日新词" hint="复习不设上限，FSRS-6 只安排快要遗忘的词。">
            <div className="daily-new-control">
              <div className="segmented">
                {[5, 10, 15, 20, 30, 50].map((n) => (
                  <button key={n} className={settings.dailyNew === n ? "is-on" : ""} onClick={() => set({ dailyNew: n })}>
                    {n}
                  </button>
                ))}
              </div>
              <label className="daily-new-custom">
                <span>自定义</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  inputMode="numeric"
                  aria-label="自定义每日新词数"
                  value={customDaily}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCustomDaily(raw);
                    const n = parseInt(raw, 10);
                    if (Number.isFinite(n) && n >= 1 && n <= 100) set({ dailyNew: n });
                  }}
                  onBlur={() => {
                    const n = parseInt(customDaily, 10);
                    if (!Number.isFinite(n)) {
                      setCustomDaily(String(settings.dailyNew));
                    } else {
                      const clamped = Math.max(1, Math.min(100, Math.round(n)));
                      set({ dailyNew: clamped });
                      setCustomDaily(String(clamped));
                    }
                  }}
                />
              </label>
            </div>
          </Field>
          <Field label="词汇起步册别" hint="每日新词优先从该册课文词表按顺序推送。">
            <div className="segmented">
              {atlas.cefr.slice(0, 4).map((l, i) => (
                <button key={l} className={settings.startLevel === i ? "is-on" : ""} onClick={() => set({ startLevel: i })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <PlanSettings />
          <Field label="目标记忆率" hint="越高复习越频繁。90% 是大多数人的甜点。">
            <div className="segmented">
              {[0.85, 0.9, 0.95].map((n) => (
                <button key={n} className={settings.retention === n ? "is-on" : ""} onClick={() => set({ retention: n })}>
                  {Math.round(n * 100)}%
                </button>
              ))}
            </div>
          </Field>
          <Field label="发音">
            <div className="segmented">
              <button className={settings.accent === "uk" ? "is-on" : ""} onClick={() => set({ accent: "uk" })}>
                英式
              </button>
              <button className={settings.accent === "us" ? "is-on" : ""} onClick={() => set({ accent: "us" })}>
                美式
              </button>
            </div>
          </Field>
          <Field label="外观">
            <div className="segmented">
              {(
                [
                  ["system", "跟随系统"],
                  ["light", "浅色"],
                  ["dark", "深色"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={settings.theme === k ? "is-on" : ""} onClick={() => set({ theme: k })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <LookSettings />
          <Toggle label="自动播放发音" on={settings.autoplay} set={(v) => set({ autoplay: v })} />
          <Toggle label="界面音效" on={settings.sfx} set={(v) => set({ sfx: v })} />
          <Toggle label="开屏动画（每天一次）" on={settings.splash} set={(v) => set({ splash: v })} />
          <Toggle
            label="复习时加入拼写题"
            on={settings.spell}
            set={(v) => {
              set({ spell: v });
              if (!v) {
                const nextSettings = { ...store.get().settings, spell: false };
                store.progress((p) => applySpellSetting(atlas, p, nextSettings));
              }
            }}
          />
          <GuideButtons />
        </section>

        <section className="panel">
          <h3 className="eyebrow">数据与备份</h3>
          <p className="muted">课文进度与词汇记忆只存在这台设备的浏览器里：没有账号，没有服务器。换设备时，导出全站快照再导入即可。</p>
          {saveError && <p className="warn-text">浏览器拒绝保存（可能是隐私模式或空间已满）。请尽快导出备份。</p>}
          <BackupBox />
          <div className="data-actions" style={{ marginTop: 16 }}>
            <button className="btn btn-ghost" onClick={downloadAnki}>
              <FileSpreadsheet size={18} /> 导出 Anki CSV
            </button>
            <button
              className="btn btn-ghost btn-danger"
              onClick={() => {
                if (confirm("确定清空全部课文与词汇学习记录？此操作无法撤销，建议先导出备份。")) {
                  resetProgress();
                  toast("学习记录已清空");
                }
              }}
            >
              <RotateCcw size={18} /> 清空记录
            </button>
          </div>
          {(progress.known?.length ?? 0) > 0 && (
            <div className="known-row">
              <span>
                手动标熟：<b>{progress.known!.length}</b> 词
              </span>
              <button
                type="button"
                className="btn btn-ghost known-row-btn"
                onClick={() => {
                  const count = progress.known?.length ?? 0;
                  if (confirm(`确定将这 ${count} 个手动标熟的词全部恢复为待学？`)) {
                    clearKnown();
                    toast("已全部恢复为待学", "ok");
                  }
                }}
              >
                全部恢复待学
              </button>
            </div>
          )}

          <div className="asset-source-box">
            <div className="asset-source-head">
              <strong>
                <Cloud size={15} /> 外置资源源（Cloudflare R2 / CDN）
              </strong>
              <span className={`asset-source-tag${savedAssetBase || ENV_ASSET_BASE ? " is-remote" : ""}`}>
                {savedAssetBase
                  ? "自定义外置源"
                  : ENV_ASSET_BASE
                    ? "构建环境变量源"
                    : "默认本地路径"}
              </span>
            </div>
            <p className="muted">
              部署到公开 GitHub Pages 时，将私有的 <code>data/lessons/</code> 与 <code>audio/</code> 传到 Cloudflare R2 后在此填入公开域名即可加载全量课文与音频（仅保存在本机浏览器）。
            </p>
            <div className="asset-source-row">
              <input
                type="url"
                className="asset-source-input"
                placeholder="https://pub-xxxx.r2.dev"
                value={assetInput}
                onChange={(e) => setAssetInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void saveAssetBase()}
                aria-label="外置资源源 URL"
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={testingAsset}
                onClick={() => void saveAssetBase()}
              >
                {testingAsset ? "检测中…" : "保存并检测"}
              </button>
              {savedAssetBase && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setCustomAssetBaseUrl("");
                    setSavedAssetBase("");
                    setAssetInput("");
                    toast("已恢复默认本地资源路径", "ok");
                  }}
                >
                  恢复默认
                </button>
              )}
            </div>
          </div>
          <ContentSourceBox />
          <SyncBox />
        </section>
      </div>
    </div>
  );
}

