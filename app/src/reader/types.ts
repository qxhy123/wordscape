// 精读器（原 split workspace）的数据形状。原始课程 JSON 字段较多，这里只收窄页面用到的部分。
import type { RawSentence } from "../course/data";

export interface MainPart {
  label?: string;
  subject?: string | null;
  predicate?: string | null;
  object?: string | null;
  complement?: string | null;
  adverbial?: string | null;
  [key: string]: unknown;
}

export interface Layer {
  text: string;
  kind?: string;
  depth?: number;
  attachesTo?: string;
  explanation?: string;
}

export interface VerbForm {
  text: string;
  form?: string;
  explanation?: string;
}

export interface JpForm {
  surface: string;
  dictionary: string;
  form: string;
  meaning?: string;
}

export interface Note {
  title: string;
  explanation: string;
}

export interface GrammarPoint {
  segment: string;
  explanation: string;
}

export interface WordingItem {
  expression: string;
  reading?: string;
  sense?: string;
  usage?: string;
  contrast?: string;
  example?: { english?: string; japanese?: string; chinese?: string };
}

export interface UsageAlt {
  english?: string;
  japanese?: string;
  difference?: string;
}

export interface UsageExample {
  english?: string;
  japanese?: string;
  chinese?: string;
  context?: string;
}

export interface Evidence {
  url?: string;
  supports?: string;
}

export interface UsageNote {
  expression: string;
  meaning?: string;
  stance?: string;
  register?: string;
  contexts?: string[];
  caution?: string;
  alternatives?: UsageAlt[];
  examples?: UsageExample[];
  evidence?: Evidence[];
}

export interface DeepDive {
  structure?: string;
  grammar?: GrammarPoint[];
  wording?: WordingItem[];
}

export interface ReaderSentence extends RawSentence {
  english?: string;
  japanese?: string;
  meaning?: string;
  speaker?: string;
  contextNote?: string;
  main?: MainPart[];
  layers?: Layer[];
  verbForms?: VerbForm[];
  forms?: JpForm[];
  notes?: Note[];
  grammarTags?: string[];
  deepDive?: DeepDive;
  usageNotes?: UsageNote[];
}

export interface ReaderParagraph {
  id: string;
  text?: string;
  kind?: string;
  speaker?: string;
  sectionId?: string;
  book_page?: number;
  pdf_page?: number;
  book_pages?: number[];
  pdf_pages?: number[];
  sentences: ReaderSentence[];
}

export interface ReaderSection {
  id?: string | null;
  title?: string;
  paragraph_ids?: string[];
}

export interface ReaderLesson {
  id: string;
  number?: number;
  lessonNumbers?: number[];
  title: string;
  label?: string | null;
  book_pages?: number[];
  pdf_pages?: number[];
  pairedLessonTitle?: string;
  paragraphs: ReaderParagraph[];
  sections?: ReaderSection[];
}

export interface BriefGoal {
  label: string;
  sentenceId: string;
}

export interface BriefGold {
  sentenceId: string;
  pattern: string;
  why?: string;
}

export interface LessonBrief {
  summary?: string;
  flow?: string[];
  goals?: BriefGoal[];
  goldSentences?: BriefGold[];
}

/** 角色 ID（不含 CSS 前缀）。 */
export type RoleId = "subj" | "pred" | "obj" | "comp" | "mod" | "conj";

/** 一句中每个字符的成分。 */
export interface SentenceRoles {
  roleAt: readonly (RoleId | "")[];
  /** 日语每个片段的起点：相邻片段成分相同时也要分开显示。 */
  starts?: ReadonlySet<number>;
}

export const ROLE_LABELS: Record<RoleId, string> = {
  subj: "主语",
  pred: "谓语",
  obj: "宾语",
  comp: "表语/补语",
  mod: "状语/修饰层",
  conj: "连接/话语",
};

/** 图例的显示顺序。 */
export const ROLE_ORDER: readonly RoleId[] = ["subj", "pred", "obj", "comp", "mod", "conj"];

export const JP_ROLE_LABELS: Record<RoleId, string> = {
  subj: "话题/主语",
  pred: "谓语/结句",
  obj: "对象/宾语",
  comp: "名述/表语",
  mod: "状语/补语/修饰",
  conj: "接续/应答",
};

export const roleFromClass = (cls: string): RoleId | "" => {
  const m = /^nce-role-(\w+)$/.exec(cls);
  return (m ? m[1] : cls) as RoleId | "";
};
