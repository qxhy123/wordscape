// 课程页的句法着色：与精读器共用教材逐句分析，按句子 ID 取每个字符的成分。
import { useEffect, useState } from "react";
import type { BookId } from "../atlas/types";
import { loadCourseLesson } from "../course/data";
import { buildSentenceRoleMap } from "./roleMap";
import type { RoleId } from "./types";

export type SentenceRoles = readonly (RoleId | "")[];

interface LessonRoles {
  key: string;
  bySentence: ReadonlyMap<string, SentenceRoles>;
  failed: boolean;
}

/** 一课英语课文的逐句成分；关闭着色时不下载分析数据。 */
export function useLessonRoles(book: BookId | undefined, lessonId: string | undefined, enabled: boolean): LessonRoles | null {
  const [loaded, setLoaded] = useState<LessonRoles | null>(null);
  const key = enabled && book && lessonId ? `${book}/${lessonId}` : "";
  useEffect(() => {
    if (!key || !book || !lessonId) return;
    let live = true;
    loadCourseLesson(book, lessonId).then(
      ({ lesson }) => {
        if (!live) return;
        const bySentence = new Map<string, SentenceRoles>();
        for (const p of lesson.paragraphs)
          for (const s of p.sentences) if (s.english) bySentence.set(s.id, buildSentenceRoleMap(s.english, s));
        setLoaded({ key, bySentence, failed: false });
      },
      () => live && setLoaded({ key, bySentence: new Map(), failed: true }),
    );
    return () => {
      live = false;
    };
  }, [key, book, lessonId]);
  return loaded?.key === key ? loaded : null;
}

/** 把句子按连续相同的成分切成片段。 */
export function roleSpans(text: string, roles: SentenceRoles): { text: string; role: RoleId | "" }[] {
  const out: { text: string; role: RoleId | "" }[] = [];
  for (let i = 0; i < text.length; ) {
    let j = i + 1;
    while (j < text.length && roles[j] === roles[i]) j++;
    out.push({ text: text.slice(i, j), role: roles[i] });
    i = j;
  }
  return out;
}
