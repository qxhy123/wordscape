// 每册听力播放列表（localStorage 'wordscape:listening-playlist-v1'），保持用户调整后的插入顺序。
import { useSyncExternalStore } from "react";

const KEY = "wordscape:listening-playlist-v1";
const EMPTY: readonly string[] = Object.freeze([]);
type Table = Record<string, readonly string[]>;

let cache: Table | null = null;
const listeners = new Set<() => void>();

const sanitize = (ids: unknown): readonly string[] => {
  if (!Array.isArray(ids)) return EMPTY;
  const set = new Set<string>();
  for (const id of ids) if (typeof id === "string" && id) set.add(id);
  return set.size ? [...set] : EMPTY;
};

const normalize = (raw: unknown): Table => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Table = {};
  for (const [book, ids] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(book)) continue;
    const clean = sanitize(ids);
    if (clean.length) out[book] = clean;
  }
  return out;
};

function load(): Table {
  if (!cache) {
    try {
      cache = normalize(JSON.parse(localStorage.getItem(KEY) || "{}"));
    } catch {
      cache = {};
    }
  }
  return cache;
}

function persist(table: Table) {
  cache = table;
  try {
    localStorage.setItem(KEY, JSON.stringify(table));
  } catch {
    // 存储不可用时只保留本次会话
  }
  listeners.forEach((f) => f());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== null) return;
    cache = null;
    listeners.forEach((f) => f());
  });
}

export function getPlaylist(bookId: number): readonly string[] {
  return load()[String(bookId)] ?? EMPTY;
}

export function setPlaylist(bookId: number, ids: readonly string[]): void {
  const key = String(bookId);
  const clean = sanitize(ids);
  const table = load();
  const prev = table[key] ?? EMPTY;
  if (clean.length === prev.length && clean.every((id, i) => id === prev[i])) return;
  const next: Table = { ...table };
  if (clean.length) next[key] = clean;
  else delete next[key];
  persist(next);
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

export function usePlaylist(bookId: number): readonly string[] {
  return useSyncExternalStore(subscribe, () => getPlaylist(bookId));
}
