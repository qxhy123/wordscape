/* 常用表达：用这一类说自己的话（造句草稿、自查点、参考句）。 */
import { useState } from "react";
import { ListenButton } from "./ExpressionCard";
import {
  emptyDraft,
  loadDrafts,
  saveDrafts,
  type DraftMap,
  type ExpressionPart,
  type ProductionDraft,
} from "./expressionsModel";
import type { ExpressionCategory, ExpressionsAudioData } from "./types";

const FIELD_LABELS = ["句子一：联系自己的经历或实际物品", "句子二：换一个不同情境", "迁移一句：换对象、时间或说话关系，再调整表达"];

export function ExpressionProduction({
  categories,
  categoryId,
  audio,
  onCategory,
  onPlay,
}: {
  categories: ExpressionCategory[];
  categoryId: string;
  audio: ExpressionsAudioData;
  onCategory: (id: string) => void;
  onPlay: (id: string, part: ExpressionPart) => void;
}) {
  const [{ drafts, storageAvailable }, setState] = useState(() => loadDrafts(categories.map((c) => c.id)));
  const [undo, setUndo] = useState<{ id: string; value: ProductionDraft } | null>(null);
  const [edited, setEdited] = useState(false);
  const category = categories.find((c) => c.id === categoryId) || categories[0];
  if (!category) return null;
  const draft = drafts[category.id] || emptyDraft();

  const commit = (next: DraftMap) => {
    setState((current) => ({ drafts: next, storageAvailable: current.storageAvailable && saveDrafts(next) }));
    setEdited(true);
  };
  const update = (patch: Partial<ProductionDraft>) => {
    setUndo(null);
    commit({ ...drafts, [category.id]: { ...draft, ...patch } });
  };
  const clear = () => {
    if (draft.sentences.every((v) => !v) && draft.checks.every((v) => !v)) return;
    setUndo({ id: category.id, value: draft });
    const next = { ...drafts };
    delete next[category.id];
    commit(next);
  };
  const restore = () => {
    if (!undo || undo.id !== category.id) return;
    commit({ ...drafts, [category.id]: undo.value });
    setUndo(null);
  };

  const written = draft.sentences.filter((v) => v.trim()).length;
  const checked = draft.checks.filter(Boolean).length;
  const storageText = storageAvailable
    ? edited
      ? "草稿已保存在当前浏览器，仅用于常用表达分类。"
      : "草稿仅保存在当前浏览器，与课文造句草稿分别记录。"
    : "无法使用浏览器存储，草稿仅在当前页暂存。";

  return (
    <>
      <label className="jpt-field">
        <span>造句话题</span>
        <select className="jpt-select" value={category.id} onChange={(e) => onCategory(e.target.value)}>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </label>
      <div className="jpt-card">
        <h3>{category.title} · 造句目标</h3>
        <p>{category.production.prompt}</p>
      </div>
      <div className="jpt-expr-fields">
        {FIELD_LABELS.map((label, i) => (
          <label key={label} className="jpt-field">
            <span>{label}</span>
            <textarea
              className="jpt-textarea"
              lang="ja"
              maxLength={3000}
              placeholder="写自己的日语句子……"
              value={draft.sentences[i]}
              onChange={(e) => update({ sentences: draft.sentences.map((v, j) => (j === i ? e.target.value : v)) })}
            />
          </label>
        ))}
      </div>
      <div className="jpt-expr-checks" role="group" aria-label="自查点">
        {category.production.checks.map((check, i) => (
          <label key={check} className="jpt-check">
            <input
              type="checkbox"
              checked={draft.checks[i] || false}
              onChange={(e) => update({ checks: draft.checks.map((v, j) => (j === i ? e.target.checked : v)) })}
            />
            {check}
          </label>
        ))}
      </div>
      <details className="jpt-expr-analysis">
        <summary>写完后再看参考（可有不同答案）</summary>
        <div className="jpt-expr-example">
          <p className="jpt-expr-example-ja" lang="ja">
            {category.production.model.japanese}
          </p>
          <p className="jpt-expr-reading" lang="ja">
            {category.production.model.reading}
          </p>
          <p className="jpt-zh" lang="zh-CN">
            {category.production.model.chinese}
          </p>
          <ListenButton audio={audio} id={category.id} part="model" label="▶ 听参考句" onPlay={onPlay} />
        </div>
      </details>
      <p className="jpt-muted" role="status">
        {storageText} 已写{written}/3句
        {edited ? `，自查${checked}/3项；自查不代表自动判对。` : "；页面不自动判定语法对错。"}
      </p>
      <div className="jpt-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>
          清空本类草稿
        </button>
        {undo && undo.id === category.id && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={restore}>
            撤销清空
          </button>
        )}
      </div>
    </>
  );
}
