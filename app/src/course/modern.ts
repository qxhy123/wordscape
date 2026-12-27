import { useEffect, useState } from "react";
import { DATA_BASE, privateDataUrl } from "../config";

export interface ModernParagraph {
  id: string;
  text: string;
  zh: string;
}

export interface ModernChange {
  original: string;
  modern: string;
  reason: string;
  tag: string;
}

export interface ModernLesson {
  book: number;
  id: string;
  tier: "T1" | "T2";
  title: string;
  modernTitle: string;
  summary: string;
  focus: string[];
  paragraphs: ModernParagraph[];
  changes: ModernChange[];
}

export interface ModernIndexEntry {
  book: number;
  lessonId: string;
  tier: "T1" | "T2";
  modernTitle: string;
  changeCount: number;
  focus: string[];
}

export type ModernIndex = Record<string, ModernIndexEntry>;

let indexPromise: Promise<ModernIndex> | null = null;
const lessonMemo = new Map<string, Promise<ModernLesson>>();

export function loadModernIndex(): Promise<ModernIndex> {
  if (!indexPromise) {
    indexPromise = fetch(`${DATA_BASE}/modern-index.json`)
      .then((r) => (r.ok ? (r.json() as Promise<ModernIndex>) : {}))
      .catch(() => ({}));
  }
  return indexPromise;
}

export function loadModernLesson(book: number, lessonId: string): Promise<ModernLesson> {
  const key = `b${book}/${lessonId}`;
  let p = lessonMemo.get(key);
  if (!p) {
    p = fetch(privateDataUrl(`modern/b${book}/${lessonId}.json`)).then((r) => {
      if (!r.ok) throw new Error(`现代重制数据读取失败（HTTP ${r.status}）`);
      return r.json() as Promise<ModernLesson>;
    });
    p.catch(() => lessonMemo.delete(key));
    lessonMemo.set(key, p);
  }
  return p;
}

export function useModernIndexEntry(lessonKey: string): ModernIndexEntry | null {
  const [entry, setEntry] = useState<ModernIndexEntry | null>(null);
  useEffect(() => {
    let alive = true;
    loadModernIndex().then((idx) => {
      if (!alive) return;
      setEntry(idx[lessonKey] ?? null);
    });
    return () => {
      alive = false;
    };
  }, [lessonKey]);
  return entry;
}

export function useModernLesson(entry: ModernIndexEntry | null) {
  const [data, setData] = useState<ModernLesson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!entry) {
      setData(null);
      setError(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    loadModernLesson(entry.book, entry.lessonId)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [entry?.book, entry?.lessonId]);

  return { data, error, loading };
}
