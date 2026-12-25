import { createContext, useContext } from "react";
import type { BookId } from "../atlas/types";
import type { CourseBook, CourseIndex } from "../course/data";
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
  focus: RoleId | null;
  lookup: IrregLookup | null;
  jpVocab: JpVocab | null;
}

export const ReaderContext = createContext<ReaderCtx | null>(null);

export function useReader(): ReaderCtx {
  const ctx = useContext(ReaderContext);
  if (!ctx) throw new Error("useReader must be used inside ReaderContext");
  return ctx;
}
