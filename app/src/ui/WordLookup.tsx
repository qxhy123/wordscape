import { Bookmark, CheckCircle2, Lightbulb, X } from "lucide-react";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useAtlas } from "../atlas/context";
import type { Accent, Atlas, Entry, Example, Sense, WordRef } from "../atlas/types";
import { play } from "../lib/audio";
import { openWord } from "../lib/router";
import { splitHighlight } from "../lib/text";
import { wordTokens } from "../lib/wordTokens";
import { isKnown, toggleBookmark, toggleKnown, useStore } from "../store/store";
import "../styles/lookup.css";
import { levelClass } from "./EntryView";
import { LineSensesContext, type LineSenses } from "./lineSenses";
import { Speak } from "./Speak";
import { pickQuickGroup, useSynGroups } from "./synonyms";
import { SynQuick } from "./SynCards";

/** Module-level registry so at most one WordLookup popover is open at a time across sentences. */
const dismissRegistry = new Set<() => void>();
function dismissOtherLookups(except?: () => void) {
  dismissRegistry.forEach((fn) => {
    if (fn !== except) fn();
  });
}

type Segment =
  | { kind: "text"; text: string }
  | { kind: "mark"; text: string }
  | { kind: "word"; text: string; ref: WordRef; sense?: number; key: string };

/**
 * Split `text` into plain runs and clickable words. `base` is the offset of `text`
 * inside the tagged lesson sentence; a tag there overrides the matched headword
 * ("found" tagged as find) and supplies the sense used in the sentence.
 */
function tokenizeSegment(
  text: string,
  atlas: Pick<Atlas, "byWord" | "byId">,
  excludeId: string,
  prefix: string,
  base: number,
  senses: LineSenses | null,
): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  for (const tok of wordTokens(text, atlas, excludeId)) {
    if (tok.start > at) out.push({ kind: "text", text: text.slice(at, tok.start) });
    const tag = senses?.get(base + tok.start);
    if (tag && tag.s === -1) {
      out.push({ kind: "text", text: tok.text });
      at = tok.start + tok.text.length;
      continue;
    }
    const tagged = tag && atlas.byId.get(tag.id);
    out.push(
      tag && tagged
        ? { kind: "word", text: tok.text, ref: tagged, sense: tag.s, key: `${prefix}-${tok.start}` }
        : { kind: "word", text: tok.text, ref: tok.ref, key: `${prefix}-${tok.start}` },
    );
    at = tok.start + tok.text.length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}

interface ActiveLookup {
  key: string;
  anchor: HTMLElement;
}

function SenseLine({ s }: { s: Sense }) {
  const colon = s.pos === "phr." ? s.en.indexOf(":") : -1;
  return (
    <>
      <div className="lookup-pop-sense-main">
        {s.pos && <span className="lookup-pop-pos">{s.pos}</span>}
        <span className="lookup-pop-zh">{s.zh}</span>
      </div>
      {s.en && (
        <p className="lookup-pop-en" lang="en">
          {colon > 0 ? (
            <>
              <b>{s.en.slice(0, colon)}</b>
              {s.en.slice(colon)}
            </>
          ) : (
            s.en
          )}
        </p>
      )}
    </>
  );
}

function ExampleRow({ entry, ex, word, accent }: { entry: Entry; ex: Example; word: string; accent: Accent }) {
  const atlas = useAtlas();
  return (
    <div className="lookup-pop-ex">
      <div className="lookup-pop-ex-row">
        <p className="lookup-pop-ex-en" lang="en">
          {renderMarkedExample(ex.en, word)}
        </p>
        <Speak url={atlas.exampleAudio(entry, ex)} text={ex.en} accent={accent} size="sm" />
      </div>
      {ex.zh && <p className="lookup-pop-ex-zh">{ex.zh}</p>}
    </div>
  );
}

function splitCol(raw: string): [string, string] {
  const idx = raw.search(/[|｜]/);
  if (idx === -1) return [raw.trim(), ""];
  return [raw.slice(0, idx).trim(), raw.slice(idx + 1).trim()];
}

function renderMarkedExample(text: string, headword: string) {
  const parts = splitHighlight(text, headword);
  if (!parts) return text;
  return (
    <>
      {parts[0]}
      <mark>{parts[1]}</mark>
      {parts[2]}
    </>
  );
}

function WordLookupPopover({
  refw,
  sense,
  anchor,
  onClose,
}: {
  refw: WordRef;
  /** The sense used in the lesson sentence, when the token was tagged. */
  sense?: number;
  anchor: HTMLElement;
  onClose: () => void;
}) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const bookmarked = useStore((s) => s.progress.bookmarks.includes(refw.id));
  const known = useStore((s) => isKnown(s.progress, refw.id));
  const popRef = useRef<HTMLDivElement>(null);
  const autoPlayedIdRef = useRef<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const entry = useMemo(() => atlas.peek(refw.id), [atlas, refw.id]);
  const synGroups = useSynGroups(refw.id);
  const cefr = atlas.cefr[refw.cefr];
  const thumbUrl = imgFailed ? null : atlas.img(refw, "thumb");

  // Reset image fallback state when word changes.
  useEffect(() => {
    setImgFailed(false);
  }, [refw.id]);

  // Auto-pronounce once when opening the mini word card.
  useEffect(() => {
    if (autoPlayedIdRef.current === refw.id) return;
    autoPlayedIdRef.current = refw.id;
    void play(atlas.audio(refw, accent), refw.word, accent);
  }, [atlas, refw, accent]);

  const updatePos = useCallback(() => {
    const pop = popRef.current;
    if (!anchor.isConnected) {
      onClose();
      return;
    }
    const r = anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) {
      onClose();
      return;
    }
    const pw = pop?.offsetWidth || Math.min(392, window.innerWidth - 24);
    const ph = pop?.offsetHeight || 220;
    const margin = 12;
    const gap = 8;

    let left = r.left + r.width / 2 - pw / 2;
    left = Math.max(margin, Math.min(window.innerWidth - pw - margin, left));

    const spaceBelow = window.innerHeight - r.bottom - margin;
    const spaceAbove = r.top - margin;
    const top =
      spaceBelow >= ph + gap || spaceBelow >= spaceAbove
        ? Math.min(window.innerHeight - ph - margin, r.bottom + gap)
        : Math.max(margin, r.top - ph - gap);

    setPos({ top: Math.round(top), left: Math.round(left) });
  }, [anchor, onClose]);

  useLayoutEffect(() => {
    updatePos();
  }, [updatePos, refw.id, thumbUrl]);

  useEffect(() => {
    const pop = popRef.current;
    if (!pop || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => updatePos());
    ro.observe(pop);
    return () => ro.disconnect();
  }, [updatePos]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popRef.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", updatePos, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [anchor, onClose, updatePos]);

  const inContext = entry && sense !== undefined && sense < entry.senses.length ? sense : undefined;
  const senses = entry?.senses ?? [];
  // In context: that sense's examples. Otherwise one example each for the first two senses.
  const examples =
    entry === undefined
      ? []
      : inContext !== undefined
        ? entry.ex.filter((x) => x.s === inContext)
        : [0, 1].map((i) => entry.ex.find((x) => x.s === i)).filter((x): x is Example => !!x);
  const otherSenses = inContext === undefined ? [] : senses.map((s, i) => ({ s, i })).filter(({ i }) => i !== inContext);
  const cols = entry?.col.slice(0, 5) ?? [];
  const fam = entry?.fam.slice(0, 4) ?? [];
  const syn = entry?.syn.slice(0, 4) ?? [];
  const quickSyn = pickQuickGroup(synGroups, refw.id, inContext);
  const tip = entry?.tip?.trim() || "";

  const accentOrder: Accent[] = accent === "us" ? ["us", "uk"] : ["uk", "us"];
  const phoneticItems = accentOrder
    .map((acc) => ({
      acc,
      label: acc === "uk" ? "英" : "美",
      ipa: (acc === "uk" ? entry?.uk : entry?.us) || (acc === accent ? refw.ipa : ""),
      url: atlas.audio(refw, acc),
    }))
    .filter((item, idx) => idx === 0 || item.ipa || item.url);

  const isRich = Boolean(thumbUrl || examples.length || cols.length || tip || senses.length > 1);

  const card = (
    <div
      ref={popRef}
      className={`lookup-pop${isRich ? " is-rich" : ""}`}
      role="dialog"
      aria-label={`${refw.word} 速查`}
      style={
        pos
          ? { top: pos.top, left: pos.left }
          : { top: -9999, left: -9999, visibility: "hidden" }
      }
    >
      <div className="lookup-pop-body">
        <div className="lookup-pop-top">
          <div className="lookup-pop-top-main">
            <div className="lookup-pop-head">
              <span className="lookup-pop-word" lang="en">
                {refw.word}
              </span>
              {cefr && <span className={`chip chip-level ${levelClass(cefr)}`}>{cefr}</span>}
              <div className="lookup-pop-head-actions">
                <button
                  type="button"
                  className={`lookup-pop-icon-btn${bookmarked ? " is-on" : ""}`}
                  onClick={() => toggleBookmark(refw.id)}
                  aria-label={bookmarked ? "取消收藏" : "收藏单词"}
                  aria-pressed={bookmarked}
                  title={bookmarked ? "取消收藏" : "收藏到生词本"}
                >
                  <Bookmark size={14} fill={bookmarked ? "currentColor" : "none"} />
                </button>
                <button
                  type="button"
                  className="lookup-pop-close"
                  onClick={onClose}
                  aria-label="关闭速查"
                  title="关闭 (Esc)"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="lookup-pop-phonetics">
              {phoneticItems.map((item) => (
                <div
                  key={item.acc}
                  className={`lookup-pop-phonetic-row${item.acc === accent ? " is-primary" : ""}`}
                >
                  <span className="lookup-pop-acc">{item.label}</span>
                  {item.ipa && <span className="lookup-pop-ipa ipa">{item.ipa}</span>}
                  <Speak
                    url={item.url}
                    text={refw.word}
                    accent={item.acc}
                    size="sm"
                  />
                </div>
              ))}
            </div>
          </div>

          {thumbUrl && (
            <img
              src={thumbUrl}
              alt={refw.word}
              className="lookup-pop-thumb"
              loading="lazy"
              onError={() => setImgFailed(true)}
              onLoad={updatePos}
            />
          )}
        </div>

        {/* Definitions: the sense used in the sentence first, otherwise every sense */}
        {inContext !== undefined ? (
          <div className="lookup-pop-context">
            <div className="lookup-pop-sec-label">文中词义</div>
            <SenseLine s={senses[inContext]} />
          </div>
        ) : senses.length > 0 ? (
          <ul className="lookup-pop-senses">
            {senses.map((s, idx) => (
              <li key={idx} className="lookup-pop-sense">
                <SenseLine s={s} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="lookup-pop-zh">{refw.zh}</p>
        )}

        {/* Example sentences with audio */}
        {entry && examples.length > 0 && (
          <div className="lookup-pop-section">
            <div className="lookup-pop-sec-label">例句</div>
            <div className="lookup-pop-exs">
              {examples.map((ex, idx) => (
                <ExampleRow key={idx} entry={entry} ex={ex} word={refw.word} accent={accent} />
              ))}
            </div>
          </div>
        )}

        {quickSyn && (
          <SynQuick group={quickSyn} wordId={refw.id} onNavigate={onClose} />
        )}

        {otherSenses.length > 0 && (
          <details className="lookup-pop-section lookup-pop-others">
            <summary className="lookup-pop-sec-label">其他词义（{otherSenses.length}）</summary>
            <ul className="lookup-pop-senses">
              {otherSenses.map(({ s, i }) => (
                <li key={i} className="lookup-pop-sense">
                  <SenseLine s={s} />
                </li>
              ))}
            </ul>
          </details>
        )}

        {/* Collocations */}
        {cols.length > 0 && (
          <div className="lookup-pop-section">
            <div className="lookup-pop-sec-label">常用搭配</div>
            <div className="lookup-pop-cols">
              {cols.map((raw, idx) => {
                const [en, zh] = splitCol(raw);
                return (
                  <span key={idx} className="lookup-pop-col">
                    <span className="lookup-pop-col-en" lang="en">
                      {en}
                    </span>
                    {zh && <span className="lookup-pop-col-zh">{zh}</span>}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Word family / Synonyms */}
        {(fam.length > 0 || (!quickSyn && syn.length > 0)) && (
          <div className="lookup-pop-meta-tags">
            {fam.length > 0 && (
              <div className="lookup-pop-tag-row">
                <span className="lookup-pop-tag-k">派生</span>
                <span className="lookup-pop-tag-v" lang="en">
                  {fam.join(" · ")}
                </span>
              </div>
            )}
            {!quickSyn && syn.length > 0 && (
              <div className="lookup-pop-tag-row">
                <span className="lookup-pop-tag-k">近义</span>
                <span className="lookup-pop-tag-v" lang="en">
                  {syn.join(", ")}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Usage tip */}
        {tip && (
          <p className="lookup-pop-tip">
            <Lightbulb size={13} />
            <span>{tip}</span>
          </p>
        )}
      </div>

      <div className="lookup-pop-foot">
        <button
          type="button"
          className={`lookup-pop-known${known ? " is-on" : ""}`}
          onClick={() => toggleKnown(refw.id)}
          aria-pressed={known}
        >
          <CheckCircle2 size={14} />
          <span>{known ? "已掌握" : "标为已掌握"}</span>
        </button>

        <button
          type="button"
          className="lookup-pop-open"
          onClick={() => {
            onClose();
            openWord(refw.id, inContext);
          }}
        >
          完整词卡 →
        </button>
      </div>
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(card, document.body)
    : null;
}

/**
 * Renders an English example sentence with `<mark>` preserved on the entry's own headword
 * and subtle inline lookup triggers for other words present in the atlas.
 */
export function InteractiveSentence({
  text,
  word,
  entryId,
  offset = 0,
}: {
  text: string;
  word: string;
  entryId: string;
  /** Offset of `text` inside the lesson sentence whose sense tags are in LineSensesContext. */
  offset?: number;
}) {
  const atlas = useAtlas();
  const senses = useContext(LineSensesContext);
  const [active, setActive] = useState<ActiveLookup | null>(null);

  const close = useCallback(() => setActive(null), []);

  useEffect(() => {
    dismissRegistry.add(close);
    return () => {
      dismissRegistry.delete(close);
    };
  }, [close]);

  // Close popover if the entry changes.
  useEffect(() => {
    setActive(null);
  }, [entryId, text]);

  const segments = useMemo<Segment[]>(() => {
    const parts = splitHighlight(text, word);
    if (!parts) return tokenizeSegment(text, atlas, entryId, "s", offset, senses);
    const after = offset + parts[0].length + parts[1].length;
    return [
      ...tokenizeSegment(parts[0], atlas, entryId, "a", offset, senses),
      { kind: "mark", text: parts[1] },
      ...tokenizeSegment(parts[2], atlas, entryId, "b", after, senses),
    ];
  }, [text, word, atlas, entryId, offset, senses]);

  const activeSeg = active
    ? segments.find(
        (seg): seg is Extract<Segment, { kind: "word" }> =>
          seg.kind === "word" && seg.key === active.key,
      )
    : undefined;

  const handleClick = (
    seg: Extract<Segment, { kind: "word" }>,
    el: HTMLElement,
  ) => {
    if (active?.key === seg.key) {
      setActive(null);
      return;
    }
    dismissOtherLookups(close);
    setActive({ key: seg.key, anchor: el });
  };

  return (
    <>
      {segments.map((seg, i) => {
        if (seg.kind === "text") return <Fragment key={i}>{seg.text}</Fragment>;
        if (seg.kind === "mark") return <mark key={i}>{seg.text}</mark>;
        const isOpen = active?.key === seg.key;
        return (
          <button
            key={seg.key}
            type="button"
            className={`lookup-word ${isOpen ? "is-open" : ""}`}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            onClick={(e) => handleClick(seg, e.currentTarget)}
          >
            {seg.text}
          </button>
        );
      })}
      {active && activeSeg && (
        <WordLookupPopover
          refw={activeSeg.ref}
          sense={activeSeg.sense}
          anchor={active.anchor}
          onClose={close}
        />
      )}
    </>
  );
}
