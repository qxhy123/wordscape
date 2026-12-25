// 日语句卡点词查义（原 japanese/assets/lesson-vocab.js）：按本课词表匹配词形，点词弹出小词卡。
import { ExternalLink, Star, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { speak } from "../jvocab/audio";
import { audioUrl, loadLessonVocab, wordHref } from "../jvocab/data";
import { JSynQuick, useJSynGroups } from "../jvocab/JSynCards";
import { toggleSaved, useVocabState } from "../jvocab/store";
import type { LessonVocabWord } from "../jvocab/types";
import type { Range } from "./roleHelpers";

export interface JpVocab {
  pattern: RegExp | null;
  byForm: Map<string, LessonVocabWord>;
}

/** 本课词表 → 最长优先的词形正则（与原站相同：取词形与活用形中 ≥2 字者，至多 180 个）。 */
export async function loadJpVocab(bookKey: string, lessonId: string): Promise<JpVocab> {
  const data = await loadLessonVocab(`${bookKey}-${lessonId}`);
  const entries: { form: string; word: LessonVocabWord }[] = [];
  for (const w of data.words || []) {
    // 数据里 f 是活用形数组（课文实际出现的词形）
    const inflected: unknown = w.f;
    const forms = [w.w, ...(Array.isArray(inflected) ? inflected.filter((x): x is string => typeof x === "string") : [])];
    for (const form of forms) if (form && form.length >= 2) entries.push({ form, word: w });
  }
  entries.sort((a, b) => b.form.length - a.form.length);
  const byForm = new Map<string, LessonVocabWord>();
  for (const e of entries) if (!byForm.has(e.form) && byForm.size < 180) byForm.set(e.form, e.word);
  if (!byForm.size) return { pattern: null, byForm };
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { pattern: new RegExp([...byForm.keys()].map(esc).join("|"), "g"), byForm };
}

export interface JpWordHit extends Range {
  word: LessonVocabWord;
}

export function findJpWordHits(text: string, vocab: JpVocab | null): JpWordHit[] {
  if (!vocab?.pattern || !text) return [];
  const hits: JpWordHit[] = [];
  vocab.pattern.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = vocab.pattern.exec(text))) {
    const word = vocab.byForm.get(m[0]);
    if (word) hits.push({ start: m.index, end: m.index + m[0].length, word });
  }
  return hits;
}

// ---- 单例弹层状态 ----
interface Open {
  word: LessonVocabWord;
  surface: string;
  anchor: HTMLElement;
}
let current: Open | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function openJpWord(word: LessonVocabWord, surface: string, anchor: HTMLElement) {
  current = current && current.anchor === anchor ? null : { word, surface, anchor };
  emit();
  if (current) void speak({ url: audioUrl(word.a), text: word.w }).catch(() => undefined);
}
const closeJpWord = () => {
  current = null;
  emit();
};

export function JpWordPopover() {
  const open = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => current,
  );
  useEffect(() => closeJpWord, []);
  return open ? <JpWordCard key={open.word.id + open.surface} {...open} /> : null;
}

function JpWordCard({ word, surface, anchor }: Open) {
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const saved = Boolean(useVocabState().cards?.[word.id]?.saved);
  const synGroup = useJSynGroups(word.id)[0];

  const place = useCallback(() => {
    const r = anchor.getBoundingClientRect();
    if (!anchor.isConnected || r.bottom < 0 || r.top > window.innerHeight) return closeJpWord();
    const pw = popRef.current?.offsetWidth || 320;
    const ph = popRef.current?.offsetHeight || 180;
    const left = Math.max(12, Math.min(window.innerWidth - pw - 12, r.left + r.width / 2 - pw / 2));
    const below = window.innerHeight - r.bottom - 12;
    const top = below >= ph + 8 || below >= r.top - 12 ? Math.min(window.innerHeight - ph - 12, r.bottom + 8) : Math.max(12, r.top - ph - 8);
    setPos({ top: Math.round(top), left: Math.round(left) });
  }, [anchor]);
  useLayoutEffect(place, [place]);
  // 近义辨析异步到达或「再看 N 句」展开后，卡片高度会变，需要重新定位。
  useLayoutEffect(() => {
    const el = popRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [place]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !anchor.contains(t)) closeJpWord();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeJpWord();
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", place, { passive: true, capture: true });
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor, place]);

  return createPortal(
    <div
      ref={popRef}
      className="lookup-pop rd-jp-pop"
      role="dialog"
      aria-label={`${word.w} 速查`}
      style={pos ? pos : { top: -9999, left: -9999, visibility: "hidden" }}
    >
      <div className="lookup-pop-body">
        <div className="lookup-pop-head">
          <span className="lookup-pop-word" lang="ja">{word.w}</span>
          <div className="lookup-pop-head-actions">
            <button type="button" className="lookup-pop-close" aria-label="关闭" onClick={closeJpWord}>
              <X size={15} />
            </button>
          </div>
        </div>
        {word.r && word.r !== word.w && <p className="rd-jp-pop-reading" lang="ja">{word.r}</p>}
        <div className="rd-jp-pop-badges">
          <span className={`chip chip-level lv-${word.lv}`}>{word.lv}</span>
          {word.core ? <span className="chip rd-jp-core">本课精讲</span> : null}
          {word.pos && <span className="rd-muted rd-small">{word.pos}</span>}
          {surface !== word.w && <span className="rd-muted rd-small">原文：{surface}</span>}
        </div>
        <p className="lookup-pop-zh">{word.zh}</p>
        {synGroup && <JSynQuick group={synGroup} wordId={word.id} onNavigate={closeJpWord} />}
        <div className="rd-jp-pop-actions">
          {word.a && (
            <button type="button" className="chip chip-btn" onClick={() => void speak({ url: audioUrl(word.a), text: word.w }).catch(() => undefined)}>
              <Volume2 size={13} /> 听发音
            </button>
          )}
          <button type="button" className={`chip chip-btn${saved ? " is-on" : ""}`} aria-pressed={saved} onClick={() => toggleSaved(word.id)}>
            <Star size={13} fill={saved ? "currentColor" : "none"} /> {saved ? "已收藏" : "收藏"}
          </button>
          <a className="chip chip-btn" href={wordHref(word.id)} onClick={closeJpWord}>
            <ExternalLink size={13} /> 查看词卡
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}
