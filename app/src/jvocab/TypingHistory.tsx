import type { TypingRecord } from "./types";

export function TypingHistory({
  records,
  best,
  modeLabel,
  sourceLabel,
}: {
  records: TypingRecord[];
  best: number;
  modeLabel: (mode: string) => string;
  sourceLabel: (source: string) => string;
}) {
  const rows = records.slice(0, 8);
  return (
    <aside className="panel jv-typing-history">
      <div className="jv-figures">
        <div>
          <b>{best || "—"}</b>
          <span>最佳速度</span>
        </div>
        <div>
          <b>{records.length}</b>
          <span>完成轮次</span>
        </div>
      </div>
      <div className="panel-head jv-mt">
        <h2 className="jv-h3">最近记录</h2>
        <span className="muted">{records.length ? `${records.length} 轮` : "还没有记录"}</span>
      </div>
      {rows.length ? (
        <div className="jv-table-wrap">
          <table className="jv-table">
            <thead>
              <tr>
                <th>日期</th>
                <th>模式</th>
                <th>词源</th>
                <th>WPM</th>
                <th>准确率</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item, index) => (
                <tr key={`${item.at}-${index}`}>
                  <td>{new Date(item.at).toLocaleDateString("zh-CN")}</td>
                  <td>{modeLabel(item.mode)}</td>
                  <td>{item.source === "level" ? `${item.level || ""} 词库` : sourceLabel(item.source)}</td>
                  <td>
                    <b>{item.wpm}</b>
                  </td>
                  <td>{item.accuracy}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">完成第一轮后，这里会留下速度与准确率。</p>
      )}
    </aside>
  );
}
