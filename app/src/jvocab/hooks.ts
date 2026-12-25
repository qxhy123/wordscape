import { useEffect, useState } from "react";
import { LEVELS, loadAllLevels, loadLevel } from "./data";
import type { Level, VocabWord } from "./types";

/** 简单异步加载钩子：fn 为 null 时不加载。 */
export function useAsync<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(fn));
  useEffect(() => {
    if (!fn) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    setError(null);
    fn().then(
      (value) => {
        if (!live) return;
        setData(value);
        setLoading(false);
      },
      (err: unknown) => {
        if (!live) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, loading };
}

export interface VocabPool {
  words: VocabWord[];
  byId: Map<string, VocabWord>;
  loading: boolean;
  error: string | null;
}

/** 按需加载若干级别并合并成词池（去重，同一级别只加载一次）。 */
export function useWordPool(levels: Level[]): VocabPool {
  const key = [...new Set(levels)].sort().join(",");
  const [words, setWords] = useState<VocabWord[]>([]);
  const [loading, setLoading] = useState(Boolean(key));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!key) {
      setWords([]);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    setError(null);
    const wanted = key.split(",") as Level[];
    Promise.all(wanted.map((level) => loadLevel(level))).then(
      (lists) => {
        if (!live) return;
        const order = new Map(LEVELS.map((level, i) => [level, i]));
        setWords(lists.flat().sort((a, b) => (order.get(a.level) ?? 9) - (order.get(b.level) ?? 9) || a.reading.localeCompare(b.reading, "ja")));
        setLoading(false);
      },
      (err: unknown) => {
        if (!live) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [key]);
  const byId = new Map(words.map((word) => [word.id, word]));
  return { words, byId, loading, error };
}

export function useAllWords(active: boolean): VocabPool {
  const [words, setWords] = useState<VocabWord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    setLoading(true);
    loadAllLevels().then(
      (all) => {
        if (!live) return;
        const order = new Map(LEVELS.map((level, i) => [level, i]));
        setWords(all.slice().sort((a, b) => (order.get(a.level) ?? 9) - (order.get(b.level) ?? 9) || a.reading.localeCompare(b.reading, "ja")));
        setLoading(false);
      },
      (err: unknown) => {
        if (!live) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [active]);
  const byId = new Map(words.map((word) => [word.id, word]));
  return { words, byId, loading, error };
}
