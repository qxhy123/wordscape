// 语法 / 收藏页共用的小组件：查询高亮、回译逐词（日语逐字）Diff、加载与错误占位。
import { Loader2 } from "lucide-react";
import { splitQuery } from "./shared";

export function Mark({ text, query }: { text: string; query: string }) {
  const parts = splitQuery(text, query);
  if (parts.length === 1) return <>{text}</>;
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i} className="gr-mark">{p}</mark> : p))}</>;
}

export function Loading({ text }: { text: string }) {
  return (
    <div className="page gr-page">
      <p className="gr-status" role="status">
        <Loader2 size={16} className="nce-spin" /> {text}
      </p>
    </div>
  );
}

export function LoadError({ error }: { error: unknown }) {
  return (
    <div className="page gr-page">
      <div className="nce-empty">
        <h3>数据读取失败</h3>
        <p>{error instanceof Error ? error.message : String(error)}</p>
      </div>
    </div>
  );
}

const isCjk = (t: string) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(t);
function tokenize(text: string) {
  if (isCjk(text)) return [...text.replace(/[\s　、。，．！？!?「」『』（）()・—―…\-.,;:'"“”‘’]/g, "")];
  return text.trim().match(/[A-Za-z0-9]+(?:[’'-][A-Za-z0-9]+)*/g) || [];
}
const norm = (w: string) => w.toLowerCase().replace(/[’']/g, "'");

interface Op {
  type: "ok" | "miss" | "extra";
  text: string;
}
/** 英语逐词、日语逐字的 LCS 对比（与原站听写 Diff 一致）。 */
export function diffSentences(target: string, typed: string) {
  const cjk = isCjk(target);
  const a = tokenize(target);
  const b = tokenize(typed);
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--) dp[i][j] = norm(a[i]) === norm(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  let matched = 0;
  while (i < m || j < n) {
    if (i < m && j < n && norm(a[i]) === norm(b[j])) {
      ops.push({ type: "ok", text: a[i] });
      matched++;
      i++;
      j++;
    } else if (j < n && (i === m || dp[i][j + 1] >= dp[i + 1][j])) ops.push({ type: "extra", text: b[j++] });
    else ops.push({ type: "miss", text: a[i++] });
  }
  return { ops, matched, total: m, extra: ops.filter((o) => o.type === "extra").length, accuracy: m ? Math.round((matched / m) * 100) : 0, cjk };
}

export function DiffView({ target, typed }: { target: string; typed: string }) {
  const r = diffSentences(target, typed);
  const unit = r.cjk ? "字" : "词";
  return (
    <div className="gr-diff">
      <p className="gr-diff-score">
        <strong>准确率 {r.accuracy}%</strong>（命中 {r.matched}/{r.total} {unit}
        {r.extra ? ` · 多写/误写 ${r.extra} 处` : ""}）
      </p>
      <p className="gr-diff-line" lang={r.cjk ? "ja" : "en"}>
        {r.ops.map((o, k) => (
          <span key={k} className={`gr-diff-${o.type}`}>
            {o.text}
            {r.cjk ? "" : " "}
          </span>
        ))}
      </p>
      <p className="muted gr-diff-legend">
        <span className="gr-diff-ok">绿色：准确</span> · <span className="gr-diff-miss">红色下划线：漏写/误写</span> ·{" "}
        <span className="gr-diff-extra">删除线：多写/误写</span>
      </p>
    </div>
  );
}
