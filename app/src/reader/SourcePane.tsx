// 左栏：按段落（日语按课文分节）通读原文，句子可点选；窄屏时在段下原地展开拆解。
import type { ReactNode } from "react";
import { LineSensesContext, lineSenses, useBookSenseTags } from "../ui/lineSenses";
import { InteractiveSentence } from "../ui/WordLookup";
import { useReader } from "./context";
import type { ReaderParagraph, ReaderSection } from "./types";

interface Props {
  selectedId: string;
  playingId: string | null;
  matchSet: Set<string> | null;
  blind: boolean;
  isPeeked: (id: string) => boolean;
  onSelect: (sid: string) => void;
  /** 英语「原文点词查义」：开启后原文里的单词可弹出词光词卡。 */
  lookupOn: boolean;
  inlineSlot: (paragraphId: string) => ReactNode;
  tools: ReactNode;
}

function locator(p: ReaderParagraph) {
  const pdf = p.pdf_pages || (p.pdf_page != null ? [p.pdf_page] : []);
  const printed = p.book_pages || (p.book_page != null ? [p.book_page] : []);
  if (!pdf.length) return null;
  return (
    <p className="rd-locator">
      PDF {pdf.join("、")}
      {printed.length ? ` · 书页 ${printed.join("、")}` : ""}
    </p>
  );
}

export function SourcePane({ selectedId, playingId, matchSet, blind, isPeeked, onSelect, lookupOn, inlineSlot, tools }: Props) {
  const { lesson, book, lang, bookId } = useReader();
  const senseTags = useBookSenseTags(bookId);
  const label = book.paragraphLabel || "段";
  const multi = lesson.paragraphs.length > 1;

  const renderOriginal = (p: ReaderParagraph) => {
    const text = p.text || "";
    let cursor = 0;
    const parts: ReactNode[] = [];
    for (const s of p.sentences) {
      const st = (lang === "ja" ? s.japanese : s.english) || "";
      const pos = st ? text.indexOf(st, cursor) : -1;
      if (pos < 0) return text;
      if (pos > cursor) parts.push(text.slice(cursor, pos));
      const hit = matchSet ? matchSet.has(s.id) : null;
      const cls = [
        "rd-src-sentence",
        s.id === selectedId && "is-selected",
        s.id === playingId && "is-playing",
        hit === true && "is-filter-match",
        hit === false && "is-filter-dim",
        blind && isPeeked(s.id) && "is-peek",
      ]
        .filter(Boolean)
        .join(" ");
      parts.push(
        lookupOn && lang === "en" ? (
          // 查词模式：句内是查词按钮，不能再套一层 <button>
          <span
            key={s.id}
            role="button"
            tabIndex={0}
            className={`${cls} is-lookup`}
            data-sid={s.id}
            aria-current={s.id === selectedId ? "true" : undefined}
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest(".lookup-word")) onSelect(s.id);
            }}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                onSelect(s.id);
              }
            }}
          >
            <LineSensesContext.Provider value={lineSenses(senseTags, s.id)}>
              <InteractiveSentence text={st} word={"\u0000"} entryId="" />
            </LineSensesContext.Provider>
          </span>
        ) : (
          <button
            key={s.id}
            type="button"
            className={cls}
            data-sid={s.id}
            aria-current={s.id === selectedId ? "true" : undefined}
            onClick={() => onSelect(s.id)}
          >
            {st}
          </button>
        ),
      );
      cursor = pos + st.length;
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
  };

  const block = (p: ReaderParagraph, idx: number) => (
    <div key={p.id} className="rd-src-block" id={p.id} data-paragraph-id={p.id}>
      {lang === "en" && multi && <span className="rd-para-label">第 {idx + 1} {label}</span>}
      {p.kind === "pattern" && <p className="rd-muted rd-small">原书句型示范</p>}
      {p.speaker && <p className="rd-speaker" lang={lang}>{p.speaker}</p>}
      <p className="rd-original" lang={lang}>{renderOriginal(p)}</p>
      {lang === "ja" && locator(p)}
      {inlineSlot(p.id)}
    </div>
  );

  const sections: ReaderSection[] = lang === "ja" && lesson.sections?.length ? lesson.sections : [{ id: null, title: "" }];
  let counter = 0;
  return (
    <section className="rd-source" aria-label="原文通读">
      <div className="rd-source-head">
        <h2>原文 · 按{label}通读</h2>
        <div className="rd-source-tools">{tools}</div>
      </div>
      <p className="rd-muted rd-small rd-source-hint">
        点击任意句子，右侧同步展开该句拆解（窄屏在段下原地展开）；音频连读时也会自动跟随。
      </p>
      {sections.map((sec, si) => {
        const paras = sec.id == null ? lesson.paragraphs : lesson.paragraphs.filter((p) => p.sectionId === sec.id);
        return (
          <section key={sec.id ?? si} className="rd-src-section">
            {sec.title && <h3>{sec.title}</h3>}
            {paras.map((p) => block(p, counter++))}
          </section>
        );
      })}
    </section>
  );
}
