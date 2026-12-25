import type { Atlas, BookId, WordRef } from "../atlas/types";
import { MEDIA } from "../atlas/types";
import { hashSeed, normalize, shuffle } from "../lib/text";
import { cefrRank, newWordCap, planInfo, routeCandidates } from "./plan";
import { isMastered, review, Rating, type Grade } from "./srs";
import { bumpDay, dayKey, REVLOG_MAX, store, type ActiveSession, type Progress, type QuizKind, type Settings, type Step } from "./store";

export function dueIds(p: Progress, now = Date.now()) {
  const known = p.known?.length ? new Set(p.known) : null;
  return Object.entries(p.cards)
    .filter(([id, c]) => c.due <= now && !known?.has(id))
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id]) => id);
}

export function newToday(p: Progress, now = Date.now()) {
  return p.days[dayKey(new Date(now))]?.n ?? 0;
}

function inBook(ref: WordRef | undefined, book: BookId): boolean {
  if (!ref) return false;
  return ref.cefr === book - 1 || ref.books.includes(book);
}

/**
 * Next unseen words along the NCE curriculum path, prioritizing the learner's
 * active/start book (`startLevel` 0..3 -> Book 1..4) in lesson order.
 */
export function nextNew(atlas: Atlas, p: Progress, settings: Settings, count: number, book?: BookId) {
  if (count <= 0) return [];
  const out: string[] = [];
  const picked = new Set<string>();
  const known = p.known?.length ? new Set(p.known) : null;
  if (!book && settings.route !== "course") return routeCandidates(atlas, p, settings, count, picked);
  const cap = book ? 5 : newWordCap(settings);

  const tryAdd = (id: string) => {
    if (out.length >= count) return;
    if (picked.has(id) || p.cards[id] || known?.has(id)) return;
    const ref = atlas.byId.get(id);
    if (!ref || cefrRank(ref.cefr) > cap) return;
    picked.add(id);
    out.push(id);
  };

  const scanBook = (b: BookId) => {
    const units = atlas.unitsByBook.get(b);
    if (units) {
      for (const u of units) {
        for (const id of u.vocab) {
          tryAdd(id);
          if (out.length >= count) return;
        }
      }
    }
    for (const w of atlas.words) {
      if (out.length >= count) return;
      if (inBook(w, b)) tryAdd(w.id);
    }
  };

  if (book) {
    scanBook(book);
    return out;
  }

  const startIdx = Math.max(0, Math.min(3, Math.round(settings.startLevel)));
  const bookOrder: BookId[] = [];
  for (let i = startIdx; i < 4; i++) bookOrder.push((i + 1) as BookId);
  for (let i = 0; i < startIdx; i++) bookOrder.push((i + 1) as BookId);

  for (const b of bookOrder) {
    scanBook(b);
    if (out.length >= count) return out;
  }
  for (const w of atlas.words) {
    tryAdd(w.id);
    if (out.length >= count) return out;
  }
  return out;
}

export function todayPlan(atlas: Atlas, p: Progress, s: Settings, now = Date.now(), book?: BookId) {
  const due = dueIds(p, now).filter((id) => {
    const ref = atlas.byId.get(id);
    if (!ref) return false;
    return book ? inBook(ref, book) : true;
  });
  // Words queued from a word page come first and do not use up the daily allowance.
  const queued = book ? [] : (p.queued ?? []).filter((id) => !p.cards[id] && atlas.byId.has(id));
  const newLeft = Math.max(0, planInfo(atlas, p, s, now).quota - newToday(p, now));
  const queuedSet = new Set(queued);
  const fresh = [...queued, ...nextNew(atlas, p, s, newLeft + queued.length, book).filter((id) => !queuedSet.has(id)).slice(0, newLeft)];
  return { due, fresh, minutes: Math.max(1, Math.round(due.length * 0.25 + fresh.length * 0.9)) };
}

function quizKind(ref: WordRef, p: Progress, s: Settings, salt: number): QuizKind {
  const c = p.cards[ref.id];
  const hasImg = !!(ref.media & MEDIA.img);
  const roll = hashSeed(ref.id + salt) % 100;
  if (!c || c.s < 2) {
    if (hasImg && roll < 45) return "picture";
    return roll < 80 ? "meaning" : "listen";
  }
  if (s.spell && (c.s >= 4 || roll < 35)) return roll < 75 ? "spell" : hasImg ? "picture" : "listen";
  return roll < 50 ? "listen" : hasImg ? "picture" : "meaning";
}

/** Distinct meaning segments of a zh gloss (senses and sub-meanings), with pos tags stripped. */
function senses(zh: string): Set<string> {
  return new Set(zh.split(/[｜|；;，,]/).map((s) => normalize(s.trim().replace(/^[a-z.]+\s*/, ""))).filter(Boolean));
}

/** Distractors that look plausible: same level, similar spelling or length, different meaning. */
export function distractors(atlas: Atlas, ref: WordRef, kind: QuizKind, seed: number) {
  const target = normalize(ref.word);
  const refSenses = senses(ref.zh);
  const pool = atlas.words;
  const scorePool = (from: number, to: number) => {
    const scored: [number, WordRef][] = [];
    for (let i = from; i < to; i++) {
      const w = pool[i];
      if (w.id === ref.id || normalize(w.word) === target) continue;
      if ([...senses(w.zh)].some((s) => refSenses.has(s))) continue; // shares a meaning with the answer
      let score = hashSeed(w.id + seed) % 100;
      if (kind === "listen" || kind === "picture") {
        if (w.word[0]?.toLowerCase() === target[0]) score += 120;
        score += Math.max(0, 60 - Math.abs(w.word.length - target.length) * 20);
      } else {
        if (w.cefr === ref.cefr) score += 40;
        if (w.zh.split(" ")[0] === ref.zh.split(" ")[0]) score += 60; // same part of speech
      }
      scored.push([score, w]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    return scored;
  };

  const start = Math.max(0, ref.order - 400);
  const end = Math.min(pool.length, ref.order + 400);
  const scored = scorePool(start, end);
  const seen = new Set<string>();
  const picks: string[] = [];
  const collect = (items: [number, WordRef][]) => {
    for (const [, w] of items) {
      const keys = kind === "meaning" ? [...senses(w.zh)] : [normalize(w.word)];
      if (keys.some((k) => seen.has(k))) continue;
      keys.forEach((k) => seen.add(k));
      picks.push(w.id);
      if (picks.length === 3) break;
    }
  };
  collect(scored);
  if (picks.length < 3 && (start > 0 || end < pool.length)) {
    collect(scorePool(0, pool.length));
  }
  return shuffle([ref.id, ...picks], seed);
}

export interface BuildSessionOptions {
  ids?: string[];
  reviewOnly?: boolean;
  newOnly?: boolean;
  book?: BookId;
  unitId?: string;
}

export function buildSession(
  atlas: Atlas,
  p: Progress,
  s: Settings,
  opts?: BuildSessionOptions,
): ActiveSession {
  const seed = Date.now();
  const explicitIds = opts?.ids ?? (opts?.unitId ? atlas.unitsById.get(opts.unitId)?.vocab : undefined);
  let validIds: string[] | undefined;
  if (explicitIds) {
    const seen = new Set<string>();
    validIds = [];
    for (const id of explicitIds) {
      if (!seen.has(id) && atlas.byId.has(id)) {
        seen.add(id);
        validIds.push(id);
      }
    }
  }

  const plan = validIds ? null : todayPlan(atlas, p, s, seed, opts?.book);
  const reviewIds = validIds
    ? opts?.newOnly
      ? []
      : validIds.filter((id) => p.cards[id])
    : opts?.newOnly
      ? []
      : plan!.due.slice(0, 120);
  const newIds = validIds
    ? opts?.reviewOnly
      ? []
      : validIds.filter((id) => !p.cards[id])
    : opts?.reviewOnly
      ? []
      : plan!.fresh;

  const steps: Step[] = [];
  const quiz = (id: string, salt: number): Step => {
    const ref = atlas.byId.get(id)!;
    const kind = quizKind(ref, p, s, seed + salt);
    return { id, kind, options: kind === "spell" ? undefined : distractors(atlas, ref, kind, seed + salt) };
  };
  // Reviews first while attention is fresh, then new words in small groups:
  // meet five, then recall those five in a different order.
  reviewIds.forEach((id, i) => steps.push(quiz(id, i)));
  for (let g = 0; g < newIds.length; g += 5) {
    const group = newIds.slice(g, g + 5);
    group.forEach((id) => steps.push({ id, kind: "intro" }));
    shuffle(group, seed + g).forEach((id, i) => steps.push(quiz(id, 1000 + g + i)));
  }
  return { id: `s${seed}`, started: seed, steps, index: 0, graded: {}, newIds, reviewIds };
}

/**
 * When spelling quizzes are disabled, rewrite remaining un-answered "spell" steps
 * in an active session into non-spell quizzes so the toggle takes effect live.
 */
export function applySpellSetting(atlas: Atlas, p: Progress, s: Settings): Progress {
  if (s.spell || !p.session || p.session.finished) return p;
  const sess = p.session;
  const startIdx = sess.pending ? sess.index + 1 : sess.index;
  let changed = false;
  const steps = sess.steps.map((step, i): Step => {
    if (i < startIdx || step.kind !== "spell") return step;
    const ref = atlas.byId.get(step.id);
    if (!ref) return step;
    changed = true;
    const seed = sess.started + i + 7919;
    const kind = quizKind(ref, p, { ...s, spell: false }, seed);
    return step.retry
      ? { id: step.id, kind, retry: true, options: distractors(atlas, ref, kind, seed) }
      : { id: step.id, kind, options: distractors(atlas, ref, kind, seed) };
  });
  return changed ? { ...p, session: { ...sess, steps } } : p;
}

/**
 * Drop steps referencing words removed from the atlas and keep session indices valid.
 * Returns null when no valid steps remain.
 */
export function sanitizeSession(atlas: Atlas, sess: ActiveSession): ActiveSession | null {
  if (!sess.steps.length) return null;
  const origIndex = Math.max(0, Math.min(sess.index, sess.steps.length));
  const hasInvalidStep = sess.steps.some((step) => !atlas.byId.has(step.id));
  const hasInvalidOption = sess.steps.some((step) => step.kind !== "intro" && step.options?.some((id) => !atlas.byId.has(id)));
  if (!hasInvalidStep && !hasInvalidOption) {
    return origIndex === sess.index ? sess : { ...sess, index: origIndex };
  }

  const currentStepDropped = origIndex < sess.steps.length && !atlas.byId.has(sess.steps[origIndex].id);
  const steps: Step[] = [];
  let index = 0;
  for (let i = 0; i < sess.steps.length; i++) {
    const step = sess.steps[i];
    const ref = atlas.byId.get(step.id);
    if (!ref) continue;
    if (i < origIndex) index++;
    if (step.kind !== "intro" && step.options && step.options.some((id) => !atlas.byId.has(id))) {
      steps.push({ ...step, options: distractors(atlas, ref, step.kind, sess.started + i) });
    } else {
      steps.push(step);
    }
  }
  if (!steps.length) return null;

  const finished = index >= steps.length ? (sess.finished ?? Date.now()) : sess.finished;
  const pending = currentStepDropped || index >= steps.length ? undefined : sess.pending;
  const newIds = sess.newIds.filter((id) => atlas.byId.has(id));
  const reviewIds = sess.reviewIds.filter((id) => atlas.byId.has(id));
  return { ...sess, steps, index, pending, finished, newIds, reviewIds };
}

export function gradeFor(kind: QuizKind, correct: boolean, ms: number, hinted: boolean): Grade {
  if (!correct) return Rating.Again;
  if (hinted) return Rating.Hard;
  const slow = kind === "spell" ? 20000 : 9000;
  const fast = kind === "spell" ? 6000 : 2500;
  if (ms > slow) return Rating.Hard;
  if (ms < fast && kind === "spell") return Rating.Easy;
  return Rating.Good;
}

/** Apply an answer. Only the first attempt for a word in a session updates memory and stats. */
export function answer(atlas: Atlas, step: Step & { kind: QuizKind }, correct: boolean, grade: Grade, value: string) {
  const { settings } = store.get();
  store.progress((p) => {
    const sess = p.session;
    if (!sess) return p;
    let next: Progress = { ...p, session: { ...sess, pending: { correct, value } } };
    const first = !(step.id in sess.graded) && !step.retry;
    if (first) {
      const now = Date.now();
      const revlog = [...(next.revlog ?? []), { id: step.id, g: grade, at: now }].slice(-REVLOG_MAX);
      next = {
        ...next,
        cards: { ...next.cards, [step.id]: review(p.cards[step.id], grade, now, settings.retention) },
        session: { ...next.session!, graded: { ...sess.graded, [step.id]: grade } },
        mistakes: correct ? next.mistakes : [step.id, ...next.mistakes.filter((x) => x !== step.id)].slice(0, 300),
        revlog,
      };
      next = bumpDay(next, { r: 1, c: correct ? 1 : 0, n: sess.newIds.includes(step.id) ? 1 : 0 });
    }
    if (!correct) {
      // Practise it again a few steps later in another format; never re-graded.
      const steps = [...next.session!.steps];
      const retries = steps.filter((x) => x.id === step.id && "retry" in x && x.retry).length;
      if (retries < 2) {
        const ref = atlas.byId.get(step.id)!;
        const kind: QuizKind = step.kind === "meaning" ? (ref.media & MEDIA.img ? "picture" : "listen") : "meaning";
        const at = Math.min(steps.length, sess.index + 4);
        steps.splice(at, 0, { id: step.id, kind, retry: true, options: distractors(atlas, ref, kind, Date.now()) });
        next = { ...next, session: { ...next.session!, steps } };
      }
    }
    return next;
  });
}

/** Move to the next step; `seconds` is time spent on this step, capped so idle tabs don't inflate stats. */
export function advance(seconds: number) {
  store.progress((p) => {
    const s = p.session;
    if (!s) return p;
    const index = s.index + 1;
    const finished = index >= s.steps.length ? Date.now() : undefined;
    const next = bumpDay(p, { t: Math.max(0, Math.min(90, Math.round(seconds))) });
    return { ...next, session: { ...s, index, pending: undefined, finished } };
  });
}

export function sessionStats(s: ActiveSession) {
  const graded = Object.values(s.graded);
  const correct = graded.filter((g) => g !== Rating.Again).length;
  return { total: graded.length, correct, accuracy: graded.length ? Math.round((correct / graded.length) * 100) : 0 };
}

export const masteredCount = (p: Progress) => Object.values(p.cards).filter(isMastered).length;
