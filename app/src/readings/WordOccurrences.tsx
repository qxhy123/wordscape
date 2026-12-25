import { ArrowUpRight, Volume2 } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { BookId } from "../atlas/types";
import { contentUrl, privateDataUrl } from "../config";
import { play } from "../lib/audio";
import { href } from "../lib/router";
import "../styles/readings-links.css";

/** `"book|lesson|sentenceId"` occurrences per word, plus lesson titles keyed `"book|lesson"`. */
interface LinksPayload {
  links: Record<string, string[]>;
  lessons: Record<string, string>;
}
/** Sentence records keyed `"book|sentenceId"` → `[en, zh, audioId]`; forms map word id → inflections. */
interface SentencesPayload {
  sentences: Record<string, [string, string, string]>;
  forms: Record<string, string[]>;
}

const BOOK_NAME = ["", "新概念英语第一册", "新概念英语第二册", "新概念英语第三册", "新概念英语第四册"];
const DEFAULT_LIMIT = 4;

let linksPromise: Promise<LinksPayload> | null = null;
let sentencesPromise: Promise<SentencesPayload> | null = null;

function fetchJson<T>(rel: string): Promise<T> {
  return fetch(privateDataUrl(rel)).then((r) => {
    if (!r.ok) throw new Error(`${rel} ${r.status}`);
    return r.json() as Promise<T>;
  });
}

function loadLinks() {
  linksPromise ??= fetchJson<LinksPayload>("readings/links.json").catch((err) => {
    linksPromise = null;
    throw err;
  });
  return linksPromise;
}

function loadSentences() {
  sentencesPromise ??= fetchJson<SentencesPayload>("readings/sentences.json").catch(() => {
    sentencesPromise = null;
    return { sentences: {}, forms: {} };
  });
  return sentencesPromise;
}

function audioSrc(audioId: string): string | null {
  if (audioId.startsWith("N-")) return contentUrl(`sentence-audio/natural/audio/${audioId}.mp3`);
  if (audioId.startsWith("E-")) return contentUrl(`sentence-audio/audio/${audioId}.mp3`);
  return null;
}

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; links: LinksPayload; sentences: SentencesPayload };

/** 「出现在新概念英语」：词条在四册课文原句中的出处，可朗读并跳到逐句精讲。 */
export function WordOccurrences({ id, word }: { id: string; word: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([loadLinks(), loadSentences()])
      .then(([links, sentences]) => alive && setState({ status: "ready", links, sentences }))
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
    };
  }, [id]);

  const sorted = useMemo(() => {
    if (state.status !== "ready") return [];
    return [...(state.links.links[id] || [])].sort((a, b) => {
      const [ba, la, sa] = a.split("|");
      const [bb, lb, sb] = b.split("|");
      return Number(ba) - Number(bb) || (Number(la.slice(1)) || 0) - (Number(lb.slice(1)) || 0) || sa.localeCompare(sb);
    });
  }, [state, id]);

  if (state.status === "loading") return null;
  if (state.status === "error") {
    return (
      <section className="panel rd-links">
        <h2>出现在新概念英语</h2>
        <p className="muted">课文关联暂时无法载入。</p>
      </section>
    );
  }
  if (!sorted.length) {
    return (
      <section className="panel rd-links">
        <h2>出现在新概念英语</h2>
        <p className="muted">教材正文中没有直接匹配到这个词形。</p>
      </section>
    );
  }

  const { sentences, forms } = state.sentences;
  const formSet = new Set([id, word.toLowerCase(), ...(forms[id] || [])]);
  const shown = expanded ? sorted : sorted.slice(0, DEFAULT_LIMIT);
  const groups = new Map<string, { book: number; lesson: string; ids: string[] }>();
  for (const occurrence of shown) {
    const [book, lesson, sentence] = occurrence.split("|");
    const key = `${book}|${lesson}`;
    if (!groups.has(key)) groups.set(key, { book: Number(book), lesson, ids: [] });
    groups.get(key)!.ids.push(sentence);
  }

  return (
    <section className="panel rd-links">
      <h2>出现在新概念英语</h2>
      <p className="muted">共 {sorted.length} 处原句，可听美音朗读或跳到逐句精讲。</p>
      {[...groups.entries()].map(([key, group]) => {
        const title = state.links.lessons[key];
        return (
          <div className="rd-links-group" key={key}>
            <h3>
              {BOOK_NAME[group.book] || `第${group.book}册`} · {group.lesson}
              {title ? ` · ${title}` : ""}
            </h3>
            <ul>
              {group.ids.map((sid) => {
                const record = sentences[`${group.book}|${sid}`];
                const link = href({ page: "read", book: group.book as BookId, lesson: group.lesson, s: sid });
                if (!record?.[0]) {
                  return (
                    <li key={sid}>
                      <a className="link" href={link}>
                        {sid}
                      </a>
                    </li>
                  );
                }
                const [en, zh, audioId] = record;
                const src = audioSrc(audioId);
                return (
                  <li key={sid} className="rd-links-item">
                    <p className="rd-links-en" lang="en">
                      {en.split(/([A-Za-z]+(?:[’'-][A-Za-z]+)*)/g).map((part, i) =>
                        formSet.has(part.toLowerCase()) ? (
                          <mark key={i}>{part}</mark>
                        ) : (
                          <Fragment key={i}>{part}</Fragment>
                        ),
                      )}
                      {src && (
                        <button
                          type="button"
                          className="icon-btn rd-links-play"
                          aria-label="朗读原句"
                          onClick={() => void play(src, en, "us")}
                        >
                          <Volume2 size={15} />
                        </button>
                      )}
                    </p>
                    {zh && <p className="rd-links-zh">{zh}</p>}
                    <a className="link rd-links-go" href={link}>
                      精讲 {sid} <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {sorted.length > DEFAULT_LIMIT && (
        <button type="button" className="btn btn-ghost rd-links-toggle" onClick={() => setExpanded((v) => !v)}>
          {expanded ? "收起其余原句" : `展开其余 ${sorted.length - shown.length} 处原句`}
        </button>
      )}
    </section>
  );
}
