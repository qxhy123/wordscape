// 智能复习中心 · 共享类型：英语与日语的词汇、难句、听写统一成同一种复习条目。

export type ReviewKind = "word" | "sentence" | "dictation";

export interface ReviewItem {
  key: string;
  kind: ReviewKind;
  lang: "en" | "ja";
  id: string;
  front: string;
  back: string;
  label: string;
  /** 毫秒时间戳；null 表示没有排期。 */
  due: number | null;
  errors: number;
  lastError: number | null;
  mastered: boolean;
  href?: string;
  audio?: string;
  /** 听写条目所属课程单元与句子 ID。 */
  unitId?: string;
  sid?: string;
}

export interface ReviewResult {
  key: string;
  at: number;
  correct: boolean;
  mastered: boolean;
  nextDue: number | null;
  kind: ReviewKind;
  lang: "en" | "ja";
}
