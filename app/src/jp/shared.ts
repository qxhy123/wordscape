/* 日语工具共享：册别映射、路由链接、一次性数据加载。 */
import { useEffect, useState } from "react";
import type { BookId } from "../atlas/types";
import { href } from "../lib/router";

export const JP_BOOK_NUMBERS: Record<string, BookId> = {
  "beginner-1": 5,
  "beginner-2": 6,
  "intermediate-1": 7,
  "intermediate-2": 8,
  "advanced-1": 9,
  "advanced-2": 10,
};

export const JP_BOOK_SHORT: Record<string, string> = {
  "beginner-1": "初级上",
  "beginner-2": "初级下",
  "intermediate-1": "中级上",
  "intermediate-2": "中级下",
  "advanced-1": "高级上",
  "advanced-2": "高级下",
};

export function jpBookId(bookId: string): BookId | null {
  return JP_BOOK_NUMBERS[bookId] ?? null;
}

/** 从日语词条／例句回到精读课文的原句。 */
export function jpReadHref(bookId: string, lessonId: string, sentenceId?: string): string {
  const book = jpBookId(bookId);
  if (!book || !lessonId) return "";
  return href({ page: "read", book, lesson: lessonId, ...(sentenceId ? { s: sentenceId } : {}) });
}

export function jpBookHref(bookId: string): string {
  const book = jpBookId(bookId);
  return book ? href({ page: "books", book }) : href({ page: "books" });
}

export interface LoadedState<T> {
  data: T | null;
  error: string | null;
}

/** 页面首次挂载时加载数据（loadCourseIndex 等已有缓存，无需重复请求）。 */
export function useLoaded<T>(load: () => Promise<T>, errorText: string): LoadedState<T> {
  const [state, setState] = useState<LoadedState<T>>({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    load().then(
      (data) => {
        if (alive) setState({ data, error: null });
      },
      () => {
        if (alive) setState({ data: null, error: errorText });
      },
    );
    return () => {
      alive = false;
    };
    // 仅在挂载时加载一次；调用方传入的 loader 在本次挂载生命周期内不会变化。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}

export function safeExternal(url: string | undefined): string {
  return /^https?:\/\//.test(url || "") ? (url as string) : "";
}
