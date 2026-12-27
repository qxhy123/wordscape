import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useModernLesson, type ModernIndexEntry } from "../course/modern";
import "../styles/modern.css";

interface ModernViewProps {
  entry: ModernIndexEntry;
}

export function ModernView({ entry }: ModernViewProps) {
  const { data, error, loading } = useModernLesson(entry);
  const [showZh, setShowZh] = useState(true);

  if (loading) {
    return (
      <section className="nce-panel modern-panel" role="tabpanel" aria-label="现代重制">
        <div className="modern-loading">
          <Loader2 size={18} className="spin" />
          <span>正在加载现代重制版本…</span>
        </div>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="nce-panel modern-panel" role="tabpanel" aria-label="现代重制">
        <p className="modern-error">{error ?? "暂无现代重制数据"}</p>
      </section>
    );
  }

  const tierLabel = data.tier === "T1" ? "T1 整课重制" : "T2 现代表达对照";

  return (
    <section className="nce-panel modern-panel" role="tabpanel" aria-label="现代重制">
      <header className="modern-head">
        <div className="modern-meta">
          <span className={`modern-tier ${data.tier === "T1" ? "is-t1" : "is-t2"}`}>{tierLabel}</span>
          {data.focus.map((tag) => (
            <span key={tag} className="modern-focus-tag">
              {tag}
            </span>
          ))}
        </div>
        <h2 className="modern-title">
          {data.modernTitle}
          {data.modernTitle !== data.title && (
            <span className="modern-title-orig">（原题：{data.title}）</span>
          )}
        </h2>
        <p className="modern-summary">{data.summary}</p>
      </header>

      <div className="modern-section">
        <div className="modern-section-head">
          <h3>现代版课文</h3>
          <button
            type="button"
            className={`modern-zh-toggle ${showZh ? "is-on" : ""}`}
            onClick={() => setShowZh((v) => !v)}
          >
            {showZh ? "隐藏中文" : "显示中文"}
          </button>
        </div>
        <div className="modern-passage">
          {data.paragraphs.map((p) => (
            <div key={p.id} className="modern-para">
              <p className="modern-en">{p.text}</p>
              {showZh && p.zh && <p className="modern-zh">{p.zh}</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="modern-section">
        <div className="modern-section-head">
          <h3>核心替换对照（{data.changes.length} 处）</h3>
        </div>
        <div className="modern-changes">
          {data.changes.map((c, idx) => (
            <div key={idx} className="modern-change-card">
              <div className="modern-change-top">
                <span className="modern-change-tag">{c.tag}</span>
              </div>
              <div className="modern-change-grid">
                <div className="modern-col is-orig">
                  <span className="modern-col-label">原表达</span>
                  <p>{c.original}</p>
                </div>
                <div className="modern-col is-new">
                  <span className="modern-col-label">现代说法</span>
                  <p>{c.modern}</p>
                </div>
              </div>
              <p className="modern-change-reason">{c.reason}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
