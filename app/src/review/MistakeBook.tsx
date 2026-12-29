// 智能复习中心 · 错题本与薄弱分析：只收纳有真实错误记录的错题，支持搜索、筛选、排序与针对练习。
import { ArrowRight, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { ReviewItem, ReviewKind } from "./types";
import { WeakTopics } from "./WeakTopics";
import "../styles/mistake-book.css";

const KIND_LABEL: Record<ReviewKind, string> = { word: "词汇", sentence: "难句", dictation: "听写" };
const LANG_LABEL: Record<"en" | "ja", string> = { en: "英语", ja: "日语" };
const KINDS: ReviewKind[] = ["word", "sentence", "dictation"];
const DAY = 86_400_000;
const MAX_PRACTICE = 20;

function errorCount(item: ReviewItem): number {
  return Number.isFinite(item.errors) ? Math.max(0, item.errors) : 0;
}

/** 只接受有效正时间戳，缺失或非法值返回 null，不猜测日期。 */
function validTime(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** 真实错题：有错误次数或最近错误记录，仅到期或未掌握但从未出错的条目不进入错题本。 */
function isMistake(item: ReviewItem): boolean {
  return errorCount(item) > 0 || validTime(item.lastError) !== null;
}

function isOverdue(due: number | null, now: number): boolean {
  const at = validTime(due);
  return at !== null && at <= now;
}

function dueText(due: number | null, now: number): string {
  if (due === null) return "无排期";
  const at = validTime(due);
  if (at === null) return "排期未知";
  if (at > now) {
    const diff = at - now;
    if (diff < DAY) return `${Math.max(1, Math.ceil(diff / 3_600_000))} 小时后到期`;
    return `${Math.ceil(diff / DAY)} 天后到期`;
  }
  const diff = now - at;
  if (diff < 3_600_000) return "刚刚到期";
  if (diff < DAY) return `${Math.floor(diff / 3_600_000)} 小时前到期`;
  return `${Math.floor(diff / DAY)} 天前到期`;
}

/** 最近出错时间未知时返回 null，由调用方省略，不虚构最近日期。 */
function whenText(at: number | null, now: number): string | null {
  const time = validTime(at);
  if (time === null) return null;
  const date = new Date(time);
  const formatted = `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
  if (time > now) return formatted;
  const diff = now - time;
  if (diff < 3_600_000) return "1 小时内";
  if (diff < DAY) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 30 * DAY) return `${Math.floor(diff / DAY)} 天前`;
  return formatted;
}

function compareMistakes(a: ReviewItem, b: ReviewItem, now: number): number {
  const errorsA = errorCount(a);
  const errorsB = errorCount(b);
  if (errorsB !== errorsA) return errorsB - errorsA;
  const overdueA = isOverdue(a.due, now) ? 1 : 0;
  const overdueB = isOverdue(b.due, now) ? 1 : 0;
  if (overdueB !== overdueA) return overdueB - overdueA;
  const lastA = validTime(a.lastError) ?? -1;
  const lastB = validTime(b.lastError) ?? -1;
  if (lastB !== lastA) return lastB - lastA;
  const dueA = validTime(a.due) ?? Number.MAX_SAFE_INTEGER;
  const dueB = validTime(b.due) ?? Number.MAX_SAFE_INTEGER;
  if (dueA !== dueB) return dueA - dueB;
  return a.key.localeCompare(b.key);
}

export function MistakeBook({ items, onStart }: { items: ReviewItem[]; onStart: (items: ReviewItem[]) => void }) {
  const [now] = useState(() => Date.now());
  const [query, setQuery] = useState("");
  const [overrides, setOverrides] = useState<Map<string, boolean>>(() => new Map());

  const mistakes = useMemo(
    () => items.filter(isMistake).sort((a, b) => compareMistakes(a, b, now)),
    [items, now],
  );

  const analysis = useMemo(() => {
    let errorTotal = 0;
    let mastered = 0;
    let dueCount = 0;
    let weakEn = 0;
    let weakJa = 0;
    const byKind: Record<ReviewKind, { weak: number; errors: number; count: number }> = {
      word: { weak: 0, errors: 0, count: 0 },
      sentence: { weak: 0, errors: 0, count: 0 },
      dictation: { weak: 0, errors: 0, count: 0 },
    };
    for (const item of mistakes) {
      const errors = errorCount(item);
      errorTotal += errors;
      byKind[item.kind].count += 1;
      byKind[item.kind].errors += errors;
      if (item.mastered) {
        mastered += 1;
      } else {
        byKind[item.kind].weak += 1;
        if (item.lang === "ja") weakJa += 1;
        else weakEn += 1;
      }
      if (isOverdue(item.due, now)) dueCount += 1;
    }
    return { errorTotal, mastered, dueCount, byKind, weakByLang: { en: weakEn, ja: weakJa } };
  }, [mistakes, now]);

  const weakCount = mistakes.length - analysis.mastered;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return mistakes;
    return mistakes.filter((item) =>
      [item.front, item.back, item.label, KIND_LABEL[item.kind], LANG_LABEL[item.lang]].some((value) =>
        value.toLowerCase().includes(q),
      ),
    );
  }, [mistakes, query]);
  const picked = useMemo(() => filtered.filter((item) => overrides.get(item.key) ?? !item.mastered), [filtered, overrides]);
  const practice = picked.slice(0, MAX_PRACTICE);
  const allFilteredSelected = filtered.length > 0 && picked.length === filtered.length;
  const hardest = KINDS.map((k) => ({ kind: k, ...analysis.byKind[k] }))
    .filter((row) => row.weak > 0)
    .sort((a, b) => b.errors - a.errors || b.weak - a.weak)[0];

  const toggle = (item: ReviewItem) =>
    setOverrides((prev) => {
      const next = new Map(prev);
      next.set(item.key, !(prev.get(item.key) ?? !item.mastered));
      return next;
    });

  const selectAll = (on: boolean) =>
    setOverrides((prev) => {
      const next = new Map(prev);
      for (const item of filtered) next.set(item.key, on);
      return next;
    });

  return (
    <section className="panel review-panel review-mistakes mistake-book" aria-labelledby="review-mistakes-title">
      <div className="review-panel-head">
        <div>
          <p className="eyebrow">薄弱分析</p>
          <h2 id="review-mistakes-title" className="review-panel-title">
            错题与薄弱项
          </h2>
        </div>
        <button type="button" className="btn btn-primary" disabled={!practice.length} onClick={() => onStart(practice)}>
          针对练习（{practice.length}）
        </button>
      </div>

      {picked.length > MAX_PRACTICE && (
        <p className="review-cap-note">
          已选 {picked.length} 项，本次最多练 {MAX_PRACTICE} 项，按当前排序取前 {MAX_PRACTICE} 项。
        </p>
      )}

      {items.length === 0 ? (
        <p className="review-intro">暂无复习记录，完成词汇、难句或听写后会自动汇总到这里。</p>
      ) : mistakes.length === 0 ? (
        <p className="review-intro">还没有错题，练习中出现失误后会自动收进来。</p>
      ) : (
        <>
          <dl className="review-mistake-stats" aria-label="薄弱概览">
            <div>
              <dt>待巩固</dt>
              <dd>
                {weakCount}
                <small>项</small>
              </dd>
            </div>
            <div>
              <dt>累计失误</dt>
              <dd>
                {analysis.errorTotal}
                <small>次</small>
              </dd>
            </div>
            <div>
              <dt>已掌握</dt>
              <dd>
                {analysis.mastered}
                <small>/ {mistakes.length}</small>
              </dd>
            </div>
            <div>
              <dt>到期项</dt>
              <dd>
                {analysis.dueCount}
                <small>项</small>
              </dd>
            </div>
          </dl>

          <div className="review-breakdown" role="group" aria-label="薄弱类型分布">
            {KINDS.map((k) => {
              const row = analysis.byKind[k];
              const pct = weakCount ? Math.round((row.weak / weakCount) * 100) : 0;
              return (
                <div key={k} className={`review-bar-row is-${k}`}>
                  <span className="review-bar-label">{KIND_LABEL[k]}</span>
                  <div className="review-bar" aria-hidden="true">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  <span className="review-bar-meta">
                    {row.weak} 项弱 · 失误 {row.errors}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="review-diagnosis">
            {weakCount
              ? `薄弱集中在${hardest ? KIND_LABEL[hardest.kind] : "词汇"}（英语 ${analysis.weakByLang.en} 项 · 日语 ${analysis.weakByLang.ja} 项），勾选下面条目就能只练这些，结果会同步记入复习。`
              : "当前错题都已掌握，可以全选或挑几条再练一轮。"}
          </p>

          <WeakTopics items={items} onStart={onStart} />

          <div className="review-filters">
            <div className="review-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="按原文、译文或标签搜索错题…"
                aria-label="搜索错题"
              />
              {query && (
                <button type="button" className="review-search-clear" onClick={() => setQuery("")} aria-label="清空搜索">
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {filtered.length ? (
            <>
              <div className="review-weak-foot">
                <div className="review-select-actions">
                  <button type="button" className="chip-btn" onClick={() => selectAll(!allFilteredSelected)}>
                    {allFilteredSelected ? "取消当前全选" : "全选当前"}
                  </button>
                  <span>
                    已选 {picked.length} / 当前 {filtered.length} 项，最多练 {MAX_PRACTICE} 项
                  </span>
                </div>
                <span className="review-select-actions">按失误次数、到期时间排序</span>
              </div>
              <ul className="review-weak-list">
                {filtered.map((item) => {
                  const on = overrides.get(item.key) ?? !item.mastered;
                  const lastSeen = whenText(item.lastError, now);
                  return (
                    <li key={item.key} className={`review-weak-item${on ? " is-selected" : ""}`}>
                      <label className="review-weak-check">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(item)}
                          aria-label={`选择 ${KIND_LABEL[item.kind]} ${item.front || item.label}`}
                        />
                      </label>
                      <div className="review-weak-main">
                        <div className="review-weak-tags">
                          <span className={`review-tag is-${item.kind}`}>{KIND_LABEL[item.kind]}</span>
                          <span className={`review-tag is-lang-${item.lang}`}>{LANG_LABEL[item.lang]}</span>
                          {item.mastered && <span className="review-tag is-mastered">已掌握</span>}
                          <span className="review-weak-label">{item.label}</span>
                        </div>
                        {item.front && <p className="review-weak-front">{item.front}</p>}
                        {item.back && item.back !== item.front && <p className="review-weak-back">{item.back}</p>}
                        {!item.front && !item.back && <p className="review-weak-back">原文与译文暂缺</p>}
                        <p className="review-weak-meta">
                          失误 {errorCount(item)} 次
                          {lastSeen ? ` · 最近出错 ${lastSeen}` : ""} · {dueText(item.due, now)}
                        </p>
                      </div>
                      {item.href && (
                        <a
                          className="link review-weak-link"
                          href={item.href}
                          aria-label={`查看原模块：${item.label}${item.front ? ` ${item.front}` : ""}`}
                        >
                          查看 <ArrowRight size={12} aria-hidden="true" />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="review-intro">没有找到匹配的错题，换个关键词试试。</p>
          )}
        </>
      )}
    </section>
  );
}
