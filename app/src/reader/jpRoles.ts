// 日语逐句成分：public/data/roles/b<册>.json 按句子 ID 存“成分字母＋字数”，如 S5M3P6，不含课文原文。
import type { BookId } from "../atlas/types";
import { loadPublic } from "../course/data";
import type { RoleId } from "./types";

export type JpRoles = Record<string, string>;

const ROLE_BY_CODE: Record<string, RoleId> = { S: "subj", P: "pred", O: "obj", C: "comp", M: "mod", J: "conj" };

export const loadJpRoles = (book: BookId) => loadPublic<JpRoles>(`roles/b${book}`);

export interface JpRoleMap {
  roleAt: (RoleId | "")[];
  /** 每个片段的起点：相邻片段成分相同时也要分开显示。 */
  starts: ReadonlySet<number>;
}

/** 片段首尾的引号和句读点不着色。 */
export function decodeJpRoles(text: string, code: string): JpRoleMap {
  const roleAt: (RoleId | "")[] = new Array(text.length).fill("");
  const starts = new Set<number>();
  let at = 0;
  for (const [, letter, length] of code.matchAll(/([A-Z])(\d+)/g)) {
    const end = at + Number(length);
    const piece = text.slice(at, end);
    const from = at + (/^[\s「『（(]*/.exec(piece)?.[0].length ?? 0);
    const to = end - (/[\s、。，．！？!?…」』）)]*$/.exec(piece)?.[0].length ?? 0);
    if (from < to) {
      roleAt.fill(ROLE_BY_CODE[letter], from, to);
      starts.add(from);
    }
    at = end;
  }
  return { roleAt, starts };
}
