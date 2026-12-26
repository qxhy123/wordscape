// 句子原文渲染：句法着色 + 不规则动词标记 + 解析条目悬停高亮，均为按字符区间切分的纯渲染。
import { useMemo, type ReactNode } from "react";
import { href } from "../lib/router";
import { InteractiveSentence } from "../ui/WordLookup";
import { decodeJpRoles } from "./jpRoles";
import { findJpWordHits, openJpWord, type JpVocab, type JpWordHit } from "./jpWords";
import { findPhraseRanges, type Range } from "./roleHelpers";
import { buildSentenceRoleMap, findIrregularHits, type IrregHit, type IrregLookup } from "./roleMap";
import { JP_ROLE_LABELS, ROLE_LABELS, type ReaderSentence, type RoleId } from "./types";

export function findJpPhraseRanges(fullText: string, phrase: string): Range[] {
  const clean = String(phrase || "").replace(/（[^）]*）|\([^)]*\)/g, "").trim();
  if (!clean) return [];
  const parts = clean.split(/\s*(?:…|\.{3}|〜|~|；|;)\s*/).filter(Boolean);
  const ranges: Range[] = [];
  let cursor = 0;
  for (const part of parts) {
    let idx = fullText.indexOf(part, cursor);
    if (idx < 0) idx = fullText.indexOf(part);
    if (idx >= 0) {
      ranges.push({ start: idx, end: idx + part.length });
      cursor = idx + part.length;
    }
  }
  return ranges;
}

interface Props {
  text: string;
  sentence: ReaderSentence;
  lang: "en" | "ja";
  syntaxOn: boolean;
  irregOn: boolean;
  focus: readonly RoleId[];
  hlPhrase: string | null;
  lookup: IrregLookup | null;
  /** 日语本课词表（点词查义）；英语走词光查词。 */
  jpVocab: JpVocab | null;
  /** 日语本句的成分编码；英语由句子分析推导。 */
  jpRole: string | undefined;
}

interface Run {
  text: string;
  role: RoleId | "";
  /** 日语片段的开头：与前一片段留出间隔。 */
  opens: boolean;
  irreg: IrregHit | null;
  hl: boolean;
  jpWord: JpWordHit | null;
}

/** 与 Lesson.tsx 相同：不在句中标记任何词头，只提供点词查义。 */
const NO_HIGHLIGHT = "\u0000";

export function SentenceText({ text, sentence, lang, syntaxOn, irregOn, focus, hlPhrase, lookup, jpVocab, jpRole }: Props) {
  const jpRoles = useMemo(() => (syntaxOn && jpRole ? decodeJpRoles(text, jpRole) : null), [syntaxOn, text, jpRole]);
  const enRoles = useMemo(
    () => (syntaxOn && lang === "en" ? buildSentenceRoleMap(text, sentence) : null),
    [syntaxOn, lang, sentence, text],
  );
  const roleAt = jpRoles?.roleAt ?? enRoles;
  const starts = jpRoles?.starts;
  const irregHits = useMemo(
    () => (irregOn && lang === "en" && lookup ? findIrregularHits(text, sentence, lookup) : []),
    [irregOn, lang, lookup, sentence, text],
  );
  const hlRanges = useMemo(
    () => (hlPhrase ? (lang === "ja" ? findJpPhraseRanges(text, hlPhrase) : findPhraseRanges(text, hlPhrase)) : []),
    [hlPhrase, lang, text],
  );

  const jpHits = useMemo(() => (lang === "ja" ? findJpWordHits(text, jpVocab) : []), [lang, text, jpVocab]);

  const runs = useMemo(() => {
    if (!roleAt && !irregHits.length && !hlRanges.length && !jpHits.length) return null;
    const jpAt: (JpWordHit | null)[] = new Array(text.length).fill(null);
    for (const h of jpHits) for (let i = h.start; i < h.end; i++) jpAt[i] = h;
    const irregAt: (IrregHit | null)[] = new Array(text.length).fill(null);
    for (const h of irregHits) for (let i = h.start; i < h.end; i++) irregAt[i] = h;
    const hlAt: boolean[] = new Array(text.length).fill(false);
    for (const r of hlRanges) for (let i = Math.max(0, r.start); i < Math.min(text.length, r.end); i++) hlAt[i] = true;
    const out: Run[] = [];
    let i = 0;
    while (i < text.length) {
      const role = roleAt?.[i] || "";
      const irreg = irregAt[i];
      const hl = hlAt[i];
      const jpWord = jpAt[i];
      let j = i + 1;
      while (j < text.length && !starts?.has(j) && (roleAt?.[j] || "") === role && irregAt[j] === irreg && hlAt[j] === hl && jpAt[j] === jpWord) j++;
      out.push({ text: text.slice(i, j), role, opens: Boolean(starts?.has(i)), irreg, hl, jpWord });
      i = j;
    }
    return out;
  }, [roleAt, starts, irregHits, hlRanges, jpHits, text]);

  // 句中文字：英语交给词光查词按钮，日语命中本课词表的词形渲染为查词按钮
  const inner = (run: Pick<Run, "text" | "jpWord">, base: number): ReactNode => {
    if (lang === "en")
      return /[A-Za-z]/.test(run.text) ? (
        <InteractiveSentence text={run.text} word={NO_HIGHLIGHT} entryId="" offset={base} />
      ) : (
        run.text
      );
    const w = run.jpWord?.word;
    if (!w) return run.text;
    return (
      <button
        type="button"
        className={`lookup-word rd-jp-word${w.core ? " is-core" : ""}`}
        lang="ja"
        aria-haspopup="dialog"
        onClick={(e) => openJpWord(w, text.slice(run.jpWord!.start, run.jpWord!.end), e.currentTarget)}
      >
        {run.text}
      </button>
    );
  };

  if (!runs) return <>{inner({ text, jpWord: null }, 0)}</>;
  const labels = lang === "ja" ? JP_ROLE_LABELS : ROLE_LABELS;
  let base = 0;
  return (
    <>
      {runs.map((run, idx) => {
        const runBase = base;
        base += run.text.length;
        if (!run.role && !run.irreg && !run.hl) return <span key={idx}>{inner(run, runBase)}</span>;
        const cls = [
          run.role && `rd-role rd-role-${run.role}`,
          run.opens && "rd-role-start",
          run.role && focus.length > 0 && !focus.includes(run.role) && "is-dim",
          run.irreg && "rd-irreg",
          run.hl && "rd-hl",
        ]
          .filter(Boolean)
          .join(" ");
        const title = [
          run.role && labels[run.role],
          run.irreg && `不规则动词：${run.irreg.info.base} → ${run.irreg.info.past} → ${run.irreg.info.part}${run.irreg.info.zh ? `（${run.irreg.info.zh}）` : ""}`,
        ]
          .filter(Boolean)
          .join(" · ");
        if (run.irreg) {
          return (
            <a key={idx} className={cls} title={title} href={href({ page: "irregular", verb: run.irreg.info.base })}>
              {run.text}
            </a>
          );
        }
        return (
          <span key={idx} className={cls} title={title || undefined}>
            {inner(run, runBase)}
          </span>
        );
      })}
    </>
  );
}
