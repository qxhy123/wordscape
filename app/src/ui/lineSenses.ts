import { createContext, useEffect, useSyncExternalStore } from "react";
import type { BookId, SenseTags } from "../atlas/types";
import { loadPublic } from "../course/data";

/** The word and sense a lesson token was tagged with, keyed by its char offset in the sentence. */
export type LineSenses = Map<number, { id: string; s: number }>;

/** Set around one lesson sentence; InteractiveSentence reads it to open the in-context sense. */
export const LineSensesContext = createContext<LineSenses | null>(null);

const tagCache = new Map<BookId, SenseTags>();
const pending = new Map<BookId, Promise<SenseTags>>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function loadBookTags(book: BookId): Promise<SenseTags> {
  let p = pending.get(book);
  if (!p) {
    p = loadPublic<SenseTags>(`senses/b${book}`)
      .then((tags) => {
        tagCache.set(book, tags);
        notify();
        return tags;
      })
      .catch((err) => {
        pending.delete(book); // allow a later mount to retry
        throw err;
      });
    pending.set(book, p);
  }
  return p;
}

/** 新概念 1–4 册的课文词义标注；其他课程没有，返回 null。 */
export function useBookSenseTags(book: BookId | null | undefined): SenseTags | null {
  const valid = book != null && book >= 1 && book <= 4;
  useEffect(() => {
    if (valid) void loadBookTags(book).catch(() => {});
  }, [valid, book]);
  return useSyncExternalStore(subscribe, () => (valid ? tagCache.get(book) ?? null : null));
}

export function lineSenses(tags: SenseTags | null, sid: string | undefined): LineSenses | null {
  const row = sid && tags?.[sid];
  if (!row) return null;
  return new Map(row.map(([at, id, s]) => [at, { id, s }]));
}
