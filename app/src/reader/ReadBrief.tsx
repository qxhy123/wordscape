// 本课导读与脉络（原 lessonBriefHTML），以及课程流程进度（造句 / 工坊）。
import { BookOpenText } from "lucide-react";
import { href } from "../lib/router";
import { useReader } from "./context";
import type { LessonBrief } from "./types";

export function ReadBrief({ brief }: { brief: LessonBrief | undefined }) {
  const { lang, bookId, lesson } = useReader();
  if (!brief) return null;
  const sLink = (sid: string) => href({ page: "read", book: bookId, lesson: lesson.id, s: sid });
  const teaser = brief.summary ? `${brief.summary.slice(0, 34)}${brief.summary.length > 34 ? "…" : ""}` : "";
  return (
    <details className="rd-brief">
      <summary>
        <BookOpenText size={16} />
        <strong>本课导读与脉络</strong>
        {teaser && <span className="rd-muted">· {teaser}</span>}
      </summary>
      <div className="rd-brief-body">
        {brief.summary && <p className="rd-brief-lead">{brief.summary}</p>}
        {brief.flow?.length ? (
          <div className="rd-brief-block">
            <h3>{lang === "ja" ? "情境与段落脉络" : "行文与段落脉络"}</h3>
            <ol className="rd-brief-flow">
              {brief.flow.map((step, i) => (
                <li key={i}>
                  <span className="rd-step">{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {brief.goals?.length ? (
          <div className="rd-brief-block">
            <h3>本课核心语法目标（点击直达例句）</h3>
            <div className="rd-brief-goals">
              {brief.goals.map((g, i) => (
                <a key={i} className="chip chip-btn" href={sLink(g.sentenceId)}>
                  {g.label} <small>{g.sentenceId}</small>
                </a>
              ))}
            </div>
          </div>
        ) : null}
        {brief.goldSentences?.length ? (
          <div className="rd-brief-block">
            <h3>值得背诵与仿写的黄金母句</h3>
            <ul className="rd-brief-gold">
              {brief.goldSentences.map((g, i) => (
                <li key={i}>
                  <a href={sLink(g.sentenceId)}>
                    <strong>{g.sentenceId}</strong>
                  </a>{" "}
                  <span className="rd-brief-pattern" lang={lang}>{g.pattern}</span>
                  {g.why && <p className="rd-muted">{g.why}</p>}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </details>
  );
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

/** 造句草稿（3 个目标）与工坊阶段（5 个）完成数，沿用原站的存储键。 */
export function lessonFlowProgress(lang: "en" | "ja", bookKey: string, lessonId: string) {
  const prefix = lang === "ja" ? "jp" : "nce";
  let practice = 0;
  const drafts = readJson(`${prefix}-production-v1-book-${bookKey}`);
  if (Array.isArray(drafts)) {
    const map = new Map(drafts.filter((e): e is [string, { sentences?: string[]; transfer?: string }] => Array.isArray(e)));
    for (const suffix of ["W01", "W02", "W03"]) {
      const d = map.get(`${lessonId}-${suffix}`);
      if (d && (d.sentences?.some((t) => t?.trim()) || d.transfer?.trim())) practice++;
    }
  }
  const ws = readJson(`${prefix}-workshop-v1-book-${bookKey}`) as { lessons?: Record<string, { completed?: Record<string, unknown> }> } | null;
  const comp = ws?.lessons?.[lessonId]?.completed || {};
  const workshop = ["spine", "damage", "rebuild", "transform", "interrogate"].filter((k) => comp[k]).length;
  return { practice, workshop };
}
