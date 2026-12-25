import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect } from "react";
import { useAtlas, useEntry } from "../atlas/context";
import { getPrevRoute, go, type Route } from "../lib/router";
import { cue } from "../lib/sound";
import { store } from "../store/store";
import { EntryView } from "../ui/EntryView";
import { WordOccurrences } from "../readings/WordOccurrences";
import { WordStudy } from "../ui/WordStudy";

function backLabel(prev: Route | null): string {
  if (!prev) return "返回词光";
  if (prev.page === "lesson") return prev.tab === "vocab" ? "返回本课词汇" : "返回课文";
  if (prev.page === "atlas") return "返回词光";
  if (prev.page === "today") return "返回今日";
  if (prev.page === "books") return "返回课程";
  if (prev.page === "practice") return "返回练习";
  if (prev.page === "me") return "返回我的";
  return "返回";
}

export function WordPage({ id, sense }: { id: string; sense?: number }) {
  const atlas = useAtlas();
  const { entry, error } = useEntry(id);
  const ref = atlas.byId.get(id);
  const prev = getPrevRoute();

  useEffect(() => {
    if (store.get().settings.sfx) void cue("page");
  }, [id]);

  const handleBack = useCallback(() => {
    if (prev) go(prev);
    else go({ page: "atlas" });
  }, [prev]);

  const neighbor = useCallback(
    (d: number) => {
      if (!ref) return;
      const n = atlas.words[ref.order + d];
      if (n) go({ page: "word", id: n.id }, null, true);
    },
    [atlas, ref],
  );

  useEffect(() => {
    if (!ref) return;
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") neighbor(-1);
      if (e.key === "ArrowRight") neighbor(1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [ref, neighbor]);

  return (
    <div className="page word-page">
      <div className="word-page-nav">
        <button type="button" className="word-back-btn" onClick={handleBack}>
          <ArrowLeft size={16} />
          <span>{backLabel(prev)}</span>
        </button>

        {ref && (
          <nav className="word-pager" aria-label="切换词条">
            <button
              type="button"
              className="icon-btn"
              onClick={() => neighbor(-1)}
              disabled={ref.order === 0}
              aria-label="上一个词"
            >
              <ChevronLeft size={19} />
            </button>
            <span className="word-pager-count">
              {(ref.order + 1).toLocaleString()} / {atlas.count.toLocaleString()}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => neighbor(1)}
              disabled={ref.order >= atlas.count - 1}
              aria-label="下一个词"
            >
              <ChevronRight size={19} />
            </button>
          </nav>
        )}
      </div>

      <article className="panel word-page-card">
        {!ref ? (
          <div className="word-page-empty">
            <p className="eyebrow">未找到词条</p>
            <h1>词库里没有这个词</h1>
            <p className="muted">可能链接已过期或单词拼写有误。</p>
            <button type="button" className="btn btn-primary" onClick={() => go({ page: "atlas" })}>
              回到词光词表
            </button>
          </div>
        ) : entry ? (
          <EntryView key={entry.id} entry={entry} sense={sense} />
        ) : error ? (
          <p className="sheet-error">{error}</p>
        ) : (
          <div className="word-page-loading" aria-busy="true">
            <span className="spinner" />
          </div>
        )}
      </article>
      {ref && <WordStudy id={ref.id} />}
      {ref && <WordOccurrences key={ref.id} id={ref.id} word={ref.word} />}
    </div>
  );
}
