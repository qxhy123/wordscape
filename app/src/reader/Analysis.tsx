// 单句拆解的各个分区：主干、逐层还原、修饰层/动词形式、活用、关键点。
import { Fragment, type ReactNode } from "react";
import { href } from "../lib/router";
import { useReader } from "./context";
import { slotRows } from "./slotRole";
import type { GrammarPoint, JpForm, Layer, MainPart, Note, ReaderSentence, VerbForm } from "./types";

/** 交互触发：悬停预览、点击锁定原句高亮。 */
export interface HlBind {
  hover: (phrase: string | null) => void;
  lock: (phrase: string) => void;
  locked: string | null;
}

export function hlProps(bind: HlBind, phrase: string) {
  return {
    className: `rd-hl-trigger${bind.locked === phrase ? " is-locked" : ""}`,
    onPointerEnter: () => bind.hover(phrase),
    onPointerLeave: () => bind.hover(null),
    onClick: (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("a, button")) return;
      bind.lock(phrase);
    },
    title: "悬停或点击高亮原句对应片段",
  };
}

function roleRows(part: MainPart, sentence: string): [string, string][] {
  const slots = slotRows(part, sentence);
  const rows: [string, string][] = [
    ["主语", part.subject || ""],
    ["谓语", part.predicate || ""],
    ["宾语", [part.object, ...slots.obj].filter(Boolean).join("；")],
    ["表语/补语", slots.comp.join("；")],
    ["状语", slots.mod.join("；")],
  ];
  return rows.filter(([, value]) => value);
}

export function Roles({ main, sentence }: { main: MainPart[]; sentence: string }) {
  return (
    <div className="rd-roles-wrap">
      {main.map((part, i) => (
        <div key={i} className="rd-roles-part">
          {part.label && <strong>{part.label}</strong>}
          <dl className="rd-roles">
            {roleRows(part, sentence).map(([label, value]) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function formatStructLine(line: string, jp: boolean): ReactNode[] {
  const re = jp ? /(\[[^\]]+\]|「[^」]+」|→|←|＋|\+)/g : /(\[[^\]]+\]|→|←|＋|\+)/g;
  return line.split(re).map((piece, i) => {
    if (!piece) return null;
    if (piece.startsWith("[")) return <span key={i} className="rd-struct-chunk">{piece.slice(1, -1)}</span>;
    if (piece.startsWith("「")) return <span key={i} className="rd-struct-chunk">{piece}</span>;
    if (/^(→|←|＋|\+)$/.test(piece)) return <span key={i} className="rd-struct-arrow">{piece}</span>;
    return <Fragment key={i}>{piece}</Fragment>;
  });
}

export function StructureMap({ raw }: { raw?: string }) {
  const { lang } = useReader();
  const text = String(raw || "").trim();
  if (!text) return null;
  const jp = lang === "ja";
  let mainLine = text;
  let layers: string[] = [];
  if (jp) {
    const parts = text.split(/[；;]\s*/).filter(Boolean);
    mainLine = parts[0];
    layers = parts.slice(1);
  } else {
    const parts = text.split(/(?:。)?\s*向内读[：:]\s*/);
    if (parts.length > 1) {
      mainLine = parts[0];
      layers = parts[1].split(/[；;]\s*/).filter(Boolean);
    }
  }
  return (
    <div className="rd-structure">
      <div className="rd-struct-main">{formatStructLine(mainLine, jp)}</div>
      {layers.length > 0 && (
        <div className="rd-struct-layers">
          {layers.map((l, i) => (
            <div key={i} className="rd-struct-layer">{formatStructLine(l, jp)}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export function GrammarReasoning({ sentence, bind }: { sentence: ReaderSentence; bind: HlBind }) {
  const { lang } = useReader();
  const dd = sentence.deepDive;
  if (!dd) return null;
  return (
    <section className="rd-grammar-deep" id={`${sentence.id}-grammar`}>
      <h4>逐层还原这句话</h4>
      <StructureMap raw={dd.structure} />
      <ol className="rd-reasoning">
        {(dd.grammar || []).map((p: GrammarPoint, i) => (
          <li key={i} {...hlProps(bind, p.segment)}>
            <p className="rd-segment" lang={lang}>{p.segment}</p>
            <p>{p.explanation}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const normDupText = (text: unknown) => String(text || "").replace(/[\s，。；：、,.!?;:「」“”‘’"'（）()]/g, "");

export function LayersAndForms({ sentence, bind, isDup }: { sentence: ReaderSentence; bind: HlBind; isDup: (t: string) => boolean }) {
  const layers: Layer[] = sentence.layers || [];
  const forms: VerbForm[] = sentence.verbForms || [];
  if (!layers.length && !forms.length) return null;
  return (
    <details className="rd-fold">
      <summary>②–③ 修饰关系与动词形式</summary>
      {layers.length > 0 && (
        <>
          <h3 className="rd-atitle">② 从句和短语在句中做什么</h3>
          {layers.map((l, i) => {
            const t = hlProps(bind, l.text);
            return (
              <div key={i} {...t} className={`${t.className} rd-layer`} style={{ marginLeft: Math.min((l.depth || 1) - 1, 5) * 16 }}>
                <span className="rd-quote" lang="en">{l.text}</span>
                <div className="rd-attach">第 {l.depth || 1} 层 · {l.kind} · 对应：{l.attachesTo}</div>
                {isDup(l.explanation || "") ? <p className="rd-muted">（详细推导见上方 ① 逐层还原）</p> : <p>{l.explanation}</p>}
              </div>
            );
          })}
        </>
      )}
      {forms.length > 0 && (
        <>
          <h3 className="rd-atitle">③ 时态 / 语态 / 非谓语</h3>
          {forms.map((v, i) => {
            const t = hlProps(bind, v.text);
            return (
              <div key={i} {...t} className={`${t.className} rd-vform`}>
                <span className="rd-quote" lang="en">{v.text}</span> <strong>— {v.form}</strong>
                <p>{v.explanation}</p>
              </div>
            );
          })}
        </>
      )}
    </details>
  );
}

export function JpForms({ forms, bind }: { forms: JpForm[]; bind: HlBind }) {
  if (!forms.length) return null;
  return (
    <section>
      <h3 className="rd-atitle">② 活用与接续</h3>
      {forms.map((v, i) => {
        const t = hlProps(bind, v.surface);
        return (
          <p key={i} {...t} className={`${t.className} rd-vform`}>
            <span lang="ja">{v.surface}</span> ← <span lang="ja">{v.dictionary}</span> · {v.form}
            <br />
            {v.meaning}
          </p>
        );
      })}
    </section>
  );
}

export function Notes({ notes, heading }: { notes: Note[]; heading: string }) {
  if (!notes.length) return null;
  return (
    <>
      <h3 className="rd-atitle">{heading}</h3>
      {notes.map((n, i) => {
        const warn = n.title.includes("原书疑似");
        return (
          <p key={i} className={`rd-note${warn ? " rd-source-warning" : ""}`}>
            <strong>{n.title}</strong>
            {n.explanation}
            {warn && <span className="rd-muted">（原书疑似错漏，已按上下文校订）</span>}
          </p>
        );
      })}
    </>
  );
}

export function TagLinks({ tags }: { tags: string[] }) {
  const { bookId } = useReader();
  if (!tags.length) return null;
  return (
    <div className="rd-tags">
      {tags.map((t) => (
        <a key={t} className="chip chip-btn" href={href({ page: "grammar", book: bookId, tag: t })}>
          {t}
        </a>
      ))}
    </div>
  );
}
