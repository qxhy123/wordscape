// 整句听写逐词（英）/ 逐字（日）LCS 比对（原 NCEStudyLab.diffSentences / diffHTML）。
export interface DiffOp {
  type: "ok" | "miss" | "extra";
  text: string;
}
export interface DiffResult {
  ops: DiffOp[];
  matched: number;
  total: number;
  extra: number;
  accuracy: number;
  cjk: boolean;
}

const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/;

function tokenize(text: string): string[] {
  if (CJK.test(text)) return [...text.replace(/[\s　、。，．！？!?「」『』（）()・—―…\-.,;:'"“”‘’]/g, "")];
  return text.trim().match(/[A-Za-z0-9]+(?:[’'-][A-Za-z0-9]+)*/g) || [];
}
const norm = (w: string) => w.toLowerCase().replace(/’/g, "'");

export function diffSentences(target: string, user: string): DiffResult {
  const cjk = CJK.test(target);
  const a = tokenize(target);
  const b = tokenize(user);
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--) dp[i][j] = norm(a[i]) === norm(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: DiffOp[] = [];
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
  const extra = ops.filter((o) => o.type === "extra").length;
  return { ops, matched, total: m, extra, accuracy: m ? Math.round((matched / m) * 100) : 0, cjk };
}

export function DiffView({ target, user }: { target: string; user: string }) {
  const r = diffSentences(target, user);
  const unit = r.cjk ? "字" : "词";
  return (
    <div className="rd-diff">
      <p className="rd-diff-score">
        <strong>准确率 {r.accuracy}%</strong>（命中 {r.matched}/{r.total} {unit}
        {r.extra ? ` · 多写/误写 ${r.extra} 处` : ""}）
      </p>
      <p className="rd-diff-line" lang={r.cjk ? "ja" : "en"}>
        {r.ops.map((o, k) => (
          <span key={k} className={`rd-diff-${o.type}`} title={o.type === "miss" ? "漏写或误写" : o.type === "extra" ? "多写或误写" : undefined}>
            {o.text}
            {r.cjk ? "" : " "}
          </span>
        ))}
      </p>
      <p className="rd-diff-legend">
        <span className="rd-diff-ok">绿色：准确</span> · <span className="rd-diff-miss">红色下划线：漏写/误写</span> · <span className="rd-diff-extra">删除线：多写/误写</span>
      </p>
    </div>
  );
}
