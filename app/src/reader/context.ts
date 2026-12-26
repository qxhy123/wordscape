import { createContext, useContext } from "react";
import type { BookId } from "../atlas/types";
import type { CourseBook, CourseIndex } from "../course/data";
import type { JpRoles } from "./jpRoles";
import type { JpVocab } from "./jpWords";
import type { IrregLookup } from "./roleMap";
import type { ReaderLesson, RoleId } from "./types";

export interface ReaderCtx {
  bookId: BookId;
  book: CourseBook;
  index: CourseIndex;
  lesson: ReaderLesson;
  lang: "en" | "ja";
  syntaxOn: boolean;
  irregOn: boolean;
  /** 句法图例选中的成分；空表示全部着色。 */
  focus: readonly RoleId[];
  lookup: IrregLookup | null;
  jpVocab: JpVocab | null;
  /** 日语全册的逐句成分；英语为空。 */
  jpRoles: JpRoles | null;
}

export const ReaderContext = createContext<ReaderCtx | null>(null);

export function useReader(): ReaderCtx {
  const ctx = useContext(ReaderContext);
  if (!ctx) throw new Error("useReader must be used inside ReaderContext");
  return ctx;
}
