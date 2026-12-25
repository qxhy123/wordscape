// 跟读提示 · 意群、重音与连读（原 NCESentenceAudio.coachingHTML，数据 pronunciation.json，键 `<册>/<句>`）。
import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { RawSentence } from "../../course/data";
import { loadPrivate, sentenceText } from "../../course/data";
import { useReadExtras } from "./context";

interface Span {
  start: number;
  end: number;
  text: string;
}
interface Tip {
  sourceText: string;
  groups: (Span & { after?: string })[];
  focus?: (Span & { reason: string })[];
  weakForms?: (Span & { possibleAmEForm: string; reason: string })[];
  linking?: (Span & { instruction: string })[];
  delivery?: { attitude?: string; pace?: string; contour?: string; avoid?: string };
  shadowingTask?: string;
}

let tipsPromise: Promise<Record<string, Tip>> | null = null;

function validTip(tip: Tip | undefined, source: string): tip is Tip {
  if (!tip || tip.sourceText !== source || !Array.isArray(tip.groups) || tip.groups.map((g) => g.text).join("") !== source) return false;
  const spans: Span[] = [...tip.groups, ...(tip.focus || []), ...(tip.weakForms || []), ...(tip.linking || [])];
  return spans.every((s) => Number.isInteger(s.start) && Number.isInteger(s.end) && s.start >= 0 && s.end > s.start && source.slice(s.start, s.end) === s.text);
}

function emphasized(tip: Tip, source: string, g: Span): ReactNode[] {
  let cursor = g.start;
  const parts: ReactNode[] = [];
  for (const f of (tip.focus || []).filter((f) => f.end > g.start && f.start < g.end).sort((a, b) => a.start - b.start)) {
    const start = Math.max(cursor, f.start);
    const end = Math.min(f.end, g.end);
    if (end <= start) continue;
    parts.push(source.slice(cursor, start), <strong key={start}>{source.slice(start, end)}</strong>);
    cursor = end;
  }
  parts.push(source.slice(cursor, g.end));
  return parts;
}

export function PronunciationTip({ sentence }: { sentence: RawSentence }) {
  const { book } = useReadExtras();
  const [tip, setTip] = useState<Tip | null>(null);
  const source = sentenceText(sentence);
  useEffect(() => {
    if (book.lang !== "en") return;
    let live = true;
    tipsPromise ||= loadPrivate<Record<string, Tip>>("pronunciation");
    tipsPromise.then(
      (all) => {
        const t = all[`${book.id}/${sentence.id}`];
        if (live) setTip(validTip(t, source) ? t : null);
      },
      () => {
        tipsPromise = null;
      },
    );
    return () => {
      live = false;
    };
  }, [book.id, book.lang, sentence.id, source]);
  if (!tip) return null;
  const d = tip.delivery || {};
  return (
    <details className="rd-tip">
      <summary>跟读提示 · 意群、重音与连读</summary>
      <p className="rd-tip-caption">这些是结合上下文的跟读建议，具体读法不止一种。粗体提示信息重心， / 表示可以轻分，不必每处都停住。</p>
      {d.attitude && <p>{d.attitude}</p>}
      <p className="rd-tip-groups" lang="en">
        {tip.groups.map((g, i) => (
          <Fragment key={i}>
            <span>{emphasized(tip, source, g)}</span>
            {i < tip.groups.length - 1 && g.after !== "join" && (
              <span className="rd-tip-boundary" aria-label="可轻分">
                {" / "}
              </span>
            )}
          </Fragment>
        ))}
      </p>
      <dl>
        <dt>语速与语流</dt>
        <dd>{d.pace}</dd>
        <dt>语调怎么走</dt>
        <dd>{d.contour}</dd>
        <dt>避免读成什么</dt>
        <dd>{d.avoid}</dd>
      </dl>
      {!!tip.focus?.length && (
        <>
          <h4>重心放在哪里</h4>
          <ul>
            {tip.focus.map((f, i) => (
              <li key={i}>
                <span lang="en">{f.text}</span>：{f.reason}
              </li>
            ))}
          </ul>
        </>
      )}
      {!!tip.weakForms?.length && (
        <>
          <h4>可采用的弱读</h4>
          <ul>
            {tip.weakForms.map((f, i) => (
              <li key={i}>
                <span lang="en">{f.text}</span>：{f.possibleAmEForm} {f.reason}
              </li>
            ))}
          </ul>
        </>
      )}
      {!!tip.linking?.length && (
        <>
          <h4>怎样衔接</h4>
          <ul>
            {tip.linking.map((f, i) => (
              <li key={i}>
                <span lang="en">{f.text}</span>：{f.instruction}
              </li>
            ))}
          </ul>
        </>
      )}
      {tip.shadowingTask && <p className="rd-tip-task"><strong>自己试一遍：</strong>{tip.shadowingTask}</p>}
    </details>
  );
}
