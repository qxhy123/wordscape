/* 课文汉字练习会话：建题与推进。 */
import { shuffle } from "./kanaModel";
import type { KanjiIndex } from "./kanjiModel";
import { optionsFor, questionPool, wordsInScope, type KanjiMode } from "./kanjiQuiz";
import type { KanjiProgress } from "./kanjiProgress";
import type { KanjiWord } from "./types";

export interface KanjiPracticeConfig {
  mode: KanjiMode;
  book: string;
  lesson: string;
  shapeSet: string;
  reviewOnly: boolean;
  character: string | null;
}

export interface KanjiSession {
  serial: number;
  config: KanjiPracticeConfig;
  queue: KanjiWord[];
  optionPool: KanjiWord[];
  index: number;
  options: KanjiWord[];
  answered: boolean;
  revealed: boolean;
  heard: boolean;
  wrongPick: string | null;
  attempts: number;
  correct: number;
  selfKnown: number;
  selfMisses: number;
  completed: boolean;
}

let serial = 0;

function withQuestion(index: KanjiIndex, session: KanjiSession): KanjiSession {
  const word = session.queue[session.index];
  const mode = session.config.mode;
  const options =
    word && (mode === "listen" || mode === "meaning" || mode === "shape")
      ? optionsFor(index, word, session.optionPool, mode, session.config.shapeSet)
      : [];
  return { ...session, options, answered: false, revealed: false, heard: false, wrongPick: null };
}

export function createKanjiSession(index: KanjiIndex, progress: KanjiProgress, config: KanjiPracticeConfig): KanjiSession {
  serial += 1;
  const optionPool = wordsInScope(index, { book: config.book, lesson: config.lesson, character: config.character });
  const pool = questionPool(
    index,
    optionPool,
    config.mode,
    config.shapeSet,
    (id) => Boolean(progress[id]?.due),
    config.reviewOnly,
  );
  return withQuestion(index, {
    serial,
    config,
    queue: shuffle(pool).slice(0, 10),
    optionPool,
    index: 0,
    options: [],
    answered: false,
    revealed: false,
    heard: false,
    wrongPick: null,
    attempts: 0,
    correct: 0,
    selfKnown: 0,
    selfMisses: 0,
    completed: false,
  });
}

export function nextKanjiQuestion(index: KanjiIndex, session: KanjiSession): KanjiSession {
  if (session.index + 1 >= session.queue.length) return { ...session, completed: true };
  return withQuestion(index, { ...session, index: session.index + 1 });
}
