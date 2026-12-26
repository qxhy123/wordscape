// 课程页的句法着色：与精读器共用数据，按句子 ID 取每个字符的成分。英语由教材逐句分析推导，日语读成分编码。
import { useEffect, useState } from "react";
import type { LessonUnit } from "../atlas/types";
import { loadCourseLesson } from "../course/data";
import { decodeJpRoles, loadJpRoles } from "./jpRoles";
import { buildSentenceRoleMap } from "./roleMap";
import type { RoleId, SentenceRoles } from "./types";

type RolesBySentence = ReadonlyMap<string, SentenceRoles>;

interface LessonRoles {
  unitId: string;
  bySentence: RolesBySentence;
  failed: boolean;
}

async function englishRoles({ book, lessonId }: LessonUnit): Promise<RolesBySentence> {
  const out = new Map<string, SentenceRoles>();
  if (!lessonId) return out;
  const { lesson } = await loadCourseLesson(book, lessonId);
  for (const p of lesson.paragraphs)
    for (const s of p.sentences) if (s.english) out.set(s.id, { roleAt: buildSentenceRoleMap(s.english, s) });
  return out;
}

async function japaneseRoles({ book, lines }: LessonUnit): Promise<RolesBySentence> {
  const codes = await loadJpRoles(book);
  const out = new Map<string, SentenceRoles>();
  for (const { sid, en } of lines) if (sid && codes[sid]) out.set(sid, decodeJpRoles(en, codes[sid]));
  return out;
}

/** 一课课文的逐句成分；关闭着色时不下载成分数据。 */
export function useLessonRoles(unit: LessonUnit | null | undefined, enabled: boolean): LessonRoles | null {
  const [loaded, setLoaded] = useState<LessonRoles | null>(null);
  useEffect(() => {
    if (!enabled || !unit) return;
    let live = true;
    (unit.lang === "ja" ? japaneseRoles(unit) : englishRoles(unit)).then(
      (bySentence) => live && setLoaded({ unitId: unit.id, bySentence, failed: false }),
      () => live && setLoaded({ unitId: unit.id, bySentence: new Map(), failed: true }),
    );
    return () => {
      live = false;
    };
  }, [unit, enabled]);
  return enabled && loaded?.unitId === unit?.id ? loaded : null;
}

/** 把句子按成分切成片段。 */
export function roleSpans(text: string, { roleAt, starts }: SentenceRoles): { text: string; role: RoleId | "" }[] {
  const out: { text: string; role: RoleId | "" }[] = [];
  for (let i = 0; i < text.length; ) {
    let j = i + 1;
    while (j < text.length && !starts?.has(j) && roleAt[j] === roleAt[i]) j++;
    out.push({ text: text.slice(i, j), role: roleAt[i] });
    i = j;
  }
  return out;
}
