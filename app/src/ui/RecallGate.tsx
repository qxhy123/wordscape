import { ArrowRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useEntry } from "../atlas/context";
import { store, useStore, type ActiveSession, type Step } from "../store/store";
import "../styles/recall.css";

const recallKey = (session: ActiveSession) => `nce-vocab-recall-${session.id}-${session.index}`;

function recallSeen(session: ActiveSession) {
  try {
    return sessionStorage.getItem(recallKey(session)) === "1";
  } catch {
    return true;
  }
}

/**
 * 复习前先回忆: before a review quiz (not a new word, not a retry, no answer pending),
 * show the word alone so the learner recalls its meaning first.
 */
export function RecallGate({ session, step, children }: { session: ActiveSession; step: Step; children: ReactNode }) {
  const recallFirst = useStore((s) => s.settings.recallFirst);
  const [needed, setNeeded] = useState(() => {
    if (!recallFirst || step.kind === "intro" || ("retry" in step && step.retry) || session.pending) return false;
    if (!store.get().progress.cards[step.id] || session.newIds.includes(step.id)) return false;
    return !recallSeen(session);
  });
  const [revealed, setRevealed] = useState(false);
  const { entry } = useEntry(needed ? step.id : null);

  if (!needed) return <>{children}</>;

  const start = () => {
    try {
      sessionStorage.setItem(recallKey(session), "1");
    } catch {
      /* 忽略配额 */
    }
    setNeeded(false);
  };

  if (!entry) return <span className="spinner" />;
  return (
    <div className="recall panel">
      <p className="stage-label">复习前先回忆</p>
      <p className="recall-word" lang="en">
        {entry.w}
      </p>
      {entry.uk && <span className="recall-ipa ipa">{entry.uk}</span>}
      <p className="muted">先在心里说出它的意思，再看答案。</p>
      <div className="recall-actions">
        <button type="button" className="btn btn-ghost" aria-expanded={revealed} onClick={() => setRevealed((v) => !v)}>
          {revealed ? "收起释义" : "显示释义"}
        </button>
        <button type="button" className="btn btn-primary" onClick={start} autoFocus>
          开始作答 <ArrowRight size={18} />
        </button>
      </div>
      {revealed && (
        <ul className="recall-senses">
          {entry.senses.map((s, i) => (
            <li key={i}>
              <span className="recall-pos">{s.pos}</span>
              <span>{s.zh}</span>
              {s.en && <span className="recall-en">{s.en}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
