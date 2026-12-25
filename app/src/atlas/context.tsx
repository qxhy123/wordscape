import { createContext, useContext, useEffect, useState } from "react";
import type { Atlas, Entry, LessonUnit } from "./types";

export const AtlasContext = createContext<Atlas | null>(null);

export function useAtlas() {
  const a = useContext(AtlasContext);
  if (!a) throw new Error("Atlas not loaded");
  return a;
}

export function useEntry(id: string | null | undefined) {
  const atlas = useAtlas();
  const [entry, setEntry] = useState<Entry | undefined>(() => (id ? atlas.peek(id) : undefined));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    const hit = atlas.peek(id);
    setEntry(hit);
    setError(null);
    if (hit) return;
    let live = true;
    atlas.entry(id).then(
      (e) => live && setEntry(e),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [atlas, id]);
  return { entry: entry?.id === id ? entry : undefined, error };
}

export function useLesson(unitId: string | null | undefined) {
  const atlas = useAtlas();
  const [lesson, setLesson] = useState<LessonUnit | undefined>(() => (unitId ? atlas.peekLesson(unitId) : undefined));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!unitId) return;
    const hit = atlas.peekLesson(unitId);
    setLesson(hit);
    setError(null);
    if (hit) return;
    let live = true;
    atlas.lesson(unitId).then(
      (l) => live && setLesson(l),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [atlas, unitId]);
  return { lesson: lesson?.id === unitId ? lesson : undefined, error };
}

export function prefetch(atlas: Atlas, ids: string[]) {
  return Promise.all(ids.map((id) => atlas.entry(id).catch(() => null)));
}
