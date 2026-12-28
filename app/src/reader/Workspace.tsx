// 左原文 / 右拆解的分栏工作区（原 mountSplitWorkspace + syncWorkspaceUI）。
import { BookA, ChevronLeft, ChevronRight, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { updateReaderState, useReaderState } from "../course/readerState";
import { useReader } from "./context";
import { useBlindListening, useSentenceAudioControl } from "./extras";
import { SentenceCard, type DeepLink } from "./SentenceCard";
import { SourcePane } from "./SourcePane";
import type { ReaderSentence } from "./types";

const NARROW_Q = "(max-width: 1080px)";
function scrollSourceSentence(root: HTMLElement, id: string, narrow: boolean, smooth?: boolean) {
  const btn = root.querySelector<HTMLElement>(`.rd-src-sentence[data-sid="${id}"]`);
  const pane = root.querySelector<HTMLElement>(".rd-source");
  if (!btn || !pane) return;
  const b = btn.getBoundingClientRect();
  if (!narrow) {
    const p = pane.getBoundingClientRect();
    if (b.top < p.top + 48 || b.bottom > p.bottom - 24)
      btn.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest" });
  } else if (b.top < 24 || b.bottom > window.innerHeight - 60) {
    btn.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}
function useNarrow() {
  return useSyncExternalStore(
    (f) => {
      const mq = window.matchMedia(NARROW_Q);
      mq.addEventListener("change", f);
      return () => mq.removeEventListener("change", f);
    },
    () => window.matchMedia(NARROW_Q).matches,
  );
}

export interface SelectOpts {
  scrollSource?: boolean;
  scrollAnalysis?: boolean;
  smooth?: boolean;
}

interface Props {
  sentences: ReaderSentence[];
  navOrder: string[];
  matchSet: Set<string> | null;
  selectedId: string;
  scrollReq: { id: string; opts: SelectOpts; n: number } | null;
  select: (id: string, opts?: SelectOpts) => void;
  deep: { sid: string; link: DeepLink } | null;
  hideAnalysis: boolean;
}

export function Workspace({ sentences, navOrder, matchSet, selectedId, scrollReq, select, deep, hideAnalysis }: Props) {
  const { lesson, lang } = useReader();
  const [sourceLookup, setSourceLookup] = useState(false);
  const narrow = useNarrow();
  const [allExpanded, setAllExpanded] = useState(false);
  const rs = useReaderState();
  const clickPlay = Boolean(rs.sourceClickPlay);
  const { blind, isPeeked } = useBlindListening();
  const audio = useSentenceAudioControl();
  const rootRef = useRef<HTMLDivElement>(null);
  const filtered = Boolean(matchSet);

  // 宽屏总有选中句
  const effectiveId = !narrow && !selectedId ? navOrder[0] || sentences[0]?.id || "" : selectedId;
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const allIds = sentences.map((s) => s.id);
  const paraOf = new Map(lesson.paragraphs.flatMap((p) => p.sentences.map((s) => [s.id, p.id] as const)));

  const navIdx = navOrder.indexOf(effectiveId);
  const allIdx = allIds.indexOf(effectiveId);
  const posText = !effectiveId
    ? "点击原文任意句子查看拆解"
    : filtered
      ? navIdx >= 0
        ? `命中 ${navIdx + 1} / ${navOrder.length} 句 · ${effectiveId}`
        : `上下文 · 第 ${allIdx + 1}/${allIds.length} 句 · ${effectiveId}`
      : `第 ${allIdx + 1} / ${allIds.length} 句 · ${effectiveId}`;
  const prevDisabled = !navOrder.length || (navIdx >= 0 && navIdx <= 0);
  const nextDisabled = !navOrder.length || (navIdx >= 0 && navIdx >= navOrder.length - 1);

  const step = (delta: number) => {
    if (!navOrder.length) return;
    const cur = navOrder.indexOf(effectiveId);
    const next = navOrder[cur < 0 ? 0 : Math.max(0, Math.min(navOrder.length - 1, cur + delta))];
    if (next) select(next, { scrollSource: true, scrollAnalysis: true });
  };
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector("[role=dialog][aria-modal=true], .sheet-backdrop")) return;
      if (e.key === "j") stepRef.current(1);
      else if (e.key === "k") stepRef.current(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 恢复上次句：初次渲染无深链、无过滤且不是第一句时，复用滚动机制定位原文句
  const restoreRef = useRef(!filtered && !scrollReq && selectedId && selectedId !== allIds[0] ? selectedId : "");
  useEffect(() => {
    const id = restoreRef.current;
    if (!id) return;
    const raf = requestAnimationFrame(() => {
      if (rootRef.current) scrollSourceSentence(rootRef.current, id, narrow);
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!scrollReq || !rootRef.current) return;
    const { id, opts } = scrollReq;
    const root = rootRef.current;
    const raf = requestAnimationFrame(() => {
      if (opts.scrollSource) scrollSourceSentence(root, id, narrow, opts.smooth);
      // 窄屏原文与拆解同页滚动会互相打断，优先保证目标原文句可见；note/view 由句卡自身定位
      if (opts.scrollAnalysis && !(narrow && opts.scrollSource)) {
        if (!narrow && !allExpanded) {
          const pane = root.querySelector<HTMLElement>(".rd-analysis-pane");
          if (pane && pane.getBoundingClientRect().top < 12) pane.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          const el = document.getElementById(id);
          if (el) {
            const r = el.getBoundingClientRect();
            if (r.top < 20 || r.top > window.innerHeight * 0.72) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [scrollReq, narrow, allExpanded]);

  const onSource = (sid: string) => {
    if (!clickPlay && narrow && !allExpanded && sid === selectedId) {
      select("");
      return;
    }
    select(sid, { scrollAnalysis: true });
    if (clickPlay) audio.playSentence(sid);
  };
  const toggleClickPlay = () =>
    updateReaderState((s) => {
      s.sourceClickPlay = !s.sourceClickPlay;
    });

  const card = (s: ReaderSentence) => (
    <SentenceCard key={s.id} sentence={s} active={s.id === effectiveId} deep={deep?.sid === s.id ? deep.link : null} />
  );
  const nav = (inline: boolean) => (
    <div className={inline ? "rd-inline-bar" : "rd-analysis-nav"}>
      <button type="button" className="chip chip-btn" disabled={prevDisabled} onClick={() => step(-1)}>
        <ChevronLeft size={14} /> 上一句
      </button>
      <span className="rd-pos">{posText}</span>
      <button type="button" className="chip chip-btn" disabled={nextDisabled} onClick={() => step(1)}>
        下一句 <ChevronRight size={14} />
      </button>
      {inline && (
        <button type="button" className="chip chip-btn" aria-label="收起本句拆解" onClick={() => select("")}>
          <X size={14} /> 收起
        </button>
      )}
    </div>
  );
  const inlineMode = narrow && !allExpanded && !hideAnalysis;
  const selected = byId.get(effectiveId);
  const selectedPara = paraOf.get(effectiveId);

  return (
    <div ref={rootRef} className={`rd-workspace${allExpanded ? " is-all-expanded" : ""}${hideAnalysis ? " is-hide-analysis" : ""}`}>
      <SourcePane
        selectedId={effectiveId}
        playingId={audio.playingId}
        matchSet={matchSet}
        blind={blind}
        isPeeked={isPeeked}
        onSelect={onSource}
        lookupOn={sourceLookup}
        inlineSlot={(pid) =>
          inlineMode && selected && pid === selectedPara ? (
            <div className="rd-inline-slot">
              {nav(true)}
              {card(selected)}
            </div>
          ) : null
        }
        tools={
          <>
          {lang === "en" && (
            <button
              type="button"
              className={`chip chip-btn${sourceLookup ? " is-on" : ""}`}
              aria-pressed={sourceLookup}
              title="开启后点击原文里的单词可弹出词光词义卡；关闭时点击原文切换句卡拆解"
              onClick={() => setSourceLookup((v) => !v)}
            >
              <BookA size={13} /> {sourceLookup ? "原文点词查义：开" : "原文点词查义：关"}
            </button>
          )}
          <button
            type="button"
            className={`chip chip-btn${clickPlay ? " is-on" : ""}`}
            aria-pressed={clickPlay}
            title="开启后点击原文句子将同时朗读该句"
            onClick={toggleClickPlay}
          >
            <Volume2 size={13} /> {clickPlay ? "点句朗读：开" : "点句朗读：关"}
          </button>
          </>
        }
      />
      {!hideAnalysis && (!narrow || allExpanded) && (
        <aside className="rd-analysis-pane" aria-label="逐句拆解">
          <div className="rd-analysis-bar">
            {nav(false)}
            <button
              type="button"
              className={`chip chip-btn${allExpanded ? " is-on" : ""}`}
              aria-pressed={allExpanded}
              title="在单句对照与展开全课所有拆解之间切换"
              onClick={() => setAllExpanded((v) => !v)}
            >
              {allExpanded ? "单句对照" : "展开全部"}
            </button>
          </div>
          <div className="rd-stage">{allExpanded ? sentences.map(card) : selected ? card(selected) : null}</div>
        </aside>
      )}
      {narrow && !allExpanded && !hideAnalysis && (
        <div className="rd-narrow-expand">
          <button type="button" className="chip chip-btn" onClick={() => setAllExpanded(true)}>
            展开全部拆解
          </button>
        </div>
      )}
    </div>
  );
}
