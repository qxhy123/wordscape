// 智能复习中心 · 本地复习结果记录（localStorage，跨标签页同步）。
import { useSyncExternalStore } from "react";
import type { ReviewResult } from "./types";

const KEY = "nce-review-history-v1";
const MAX = 2000;

function validResult(v: unknown): v is ReviewResult {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.key === "string" &&
    typeof r.at === "number" &&
    Number.isFinite(r.at) &&
    typeof r.correct === "boolean" &&
    typeof r.mastered === "boolean" &&
    (r.nextDue === null || (typeof r.nextDue === "number" && Number.isFinite(r.nextDue))) &&
    (r.kind === "word" || r.kind === "sentence" || r.kind === "dictation") &&
    (r.lang === "en" || r.lang === "ja")
  );
}

function read(): ReviewResult[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(validResult).slice(-MAX) : [];
  } catch {
    return [];
  }
}

let cache: ReviewResult[] = typeof localStorage !== "undefined" ? read() : [];
const subs = new Set<() => void>();

export function getReviewHistory(): ReviewResult[] {
  return cache;
}

export function recordResult(result: ReviewResult): void {
  cache = [...cache, result].slice(-MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* 浏览器存储不可用时仅保留本次会话 */
  }
  subs.forEach((f) => f());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    cache = read();
    subs.forEach((f) => f());
  });
}

export function useReviewHistory(): ReviewResult[] {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => cache,
    () => cache,
  );
}
