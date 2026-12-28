// 课程书架上的入口：每册的逐句精读 / 造句 / 语法索引 / 工坊，以及英语、日语两侧的全局工具（原 home.html 英语区、日语区与 japanese/index.html 学习库）。
import {
  BookMarked,
  BookOpenText,
  Feather,
  Hammer,
  Headphones,
  Languages,
  Library,
  ListTree,
  Map as MapIcon,
  MessageSquareQuote,
  PenLine,
  ScrollText,
  Shuffle,
  type LucideIcon,
} from "lucide-react";
import { useMemo } from "react";
import type { BookId } from "../atlas/types";
import { useCourseProgress } from "../course/progress";
import { JP_KEYS } from "../course/readerState";
import { href, type Route, type ToolId } from "../lib/router";
import "../styles/hub.css";
import { JP_LIBRARY, JP_LIBRARY_SUMMARY } from "./jpLibrary";
import { collectHubStats } from "./stats";

interface Tool {
  route: Route;
  icon: LucideIcon;
  title: string;
  desc: string;
  tone?: "sage" | "sky" | "ochre";
}

const tool = (t: ToolId): Route => ({
  page: "tool",
  tool: t,
  rest: [],
  params: {},
});

const EN_TOOLS: Tool[] = [
  { route: { page: "grammar-map", lang: "en" }, icon: MapIcon, title: "跨四册语法阶梯地图", desc: "6 大体系 · 33 个标准专题 · 一至四册纵向进阶" },
  { route: { page: "bookmarks" }, icon: BookMarked, title: "难句收藏与复习", desc: "精读时收藏的难句 · 按间隔复习听写", tone: "ochre" },
  { route: { page: "irregular" }, icon: Shuffle, title: "不规则动词", desc: "四册课文里的不规则动词变化与原句", tone: "sage" },
  { route: tool("readings"), icon: Library, title: "词光 · 书房短文", desc: "双语短读与 T/F/NG 理解题", tone: "sky" },
  { route: { page: "spoken" }, icon: Headphones, title: "走遍美国 · Brooklyn Days", desc: "54 集情景口语剧 · 角色扮演与开口操练" },
];

const JA_TOOLS: Tool[] = [
  { route: tool("kana"), icon: Languages, title: "五十音入门", desc: "先把五十音听熟、认熟：平片假名对照、离线读音与五种记忆练习", tone: "sage" },
  { route: tool("kanji"), icon: ScrollText, title: "课文汉字", desc: "六册 1,690 个汉字与「々」，按课查出处、音训读音与整词跟读", tone: "sky" },
  { route: tool("expressions"), icon: MessageSquareQuote, title: "常用表达分类", desc: "颜色、时间、物品、外观、性格等分类辨析，听读后自己造句", tone: "ochre" },
  { route: tool("jvocab"), icon: Feather, title: "N5–N1 词汇", desc: "7,743 个 JLPT 词条、教材出处、间隔复习、打字练习与短读书房" },
  { route: { page: "grammar-map", lang: "ja" }, icon: MapIcon, title: "跨六册日语语法地图", desc: "9,770 个语法点归并为 6 大支柱 · 30 个专题，初上至高下阶梯对照", tone: "sky" },
  { route: { page: "bookmarks" }, icon: BookMarked, title: "难句收藏与复习", desc: "日语难句收藏 · 按间隔复习", tone: "ochre" },
];

/** 当前册的四个学习入口（放在书籍横幅里）。 */
export function BookEntries({ book, firstLesson }: { book: BookId; firstLesson?: string }) {
  const { reader } = useCourseProgress();
  const s = useMemo(() => collectHubStats(reader), [reader]);
  const ws = book <= 4 ? s.workshop.byBook[book] : undefined;
  const jp = book >= 5 ? s.jp.byBook[JP_KEYS[book - 5]] : undefined;
  const wsDue = ws?.due ?? jp?.wsDue ?? 0;
  const written = (book <= 4 ? s.nce.byBook[book]?.written : jp?.written) ?? 0;
  return (
    <div className="hub-book-entries" aria-label="本册学习入口">
      {firstLesson && (
        <a className="hub-pill" href={href({ page: "read", book, lesson: firstLesson })}>
          <BookOpenText size={14} /> 逐句深度解析
        </a>
      )}
      <a className="hub-pill" href={href({ page: "compose", book })}>
        <PenLine size={14} /> 造句练习{written ? `（${written}）` : ""}
      </a>
      <a className="hub-pill" href={href({ page: "grammar", book })}>
        <ListTree size={14} /> 语法索引
      </a>
      <a className={`hub-pill${wsDue ? " is-terra" : ""}`} href={href({ page: "workshop", book })}>
        <Hammer size={14} /> 整课工坊{wsDue ? ` · 到期 ${wsDue}` : ""}
      </a>
    </div>
  );
}

/** 日语书册的学习库信息（原 japanese/library.js）。 */
export function jpLibraryOf(book: BookId) {
  return book >= 5 ? JP_LIBRARY[book - 5] : undefined;
}

export function LangTools({ lang }: { lang: "en" | "ja" }) {
  const tools = lang === "ja" ? JA_TOOLS : EN_TOOLS;
  return (
    <section className="hub-section" aria-label={lang === "ja" ? "日语配套工具" : "英语配套工具"}>
      <div className="hub-section-head">
        <h2>{lang === "ja" ? "读懂语法，也读懂说话分寸" : "四册配套工具"}</h2>
        <span className="muted">{lang === "ja" ? JP_LIBRARY_SUMMARY : "语法地图 · 难句复习 · 不规则动词 · 书房 · 口语剧"}</span>
      </div>
      {lang === "ja" && (
        <div className="hub-lib-intro">
          <p>按初级、中级、高级逐步阅读。每个原文单位结合上下文解释助词、活用、词义和搭配；重点表达进一步说明人物关系、语气、场合及更合适的替换。</p>
          <p>用关键句法和搭配写自己的话，每个目标先写两句，再自查并换情境练一句。草稿保存在当前浏览器。</p>
        </div>
      )}
      <div className="hub-tools">
        {tools.map((t) => {
          const Icon = t.icon;
          return (
            <a key={t.title} className={`hub-tool${t.tone ? ` tone-${t.tone}` : ""}`} href={href(t.route)}>
              <span className="hub-tool-ico">
                <Icon size={17} />
              </span>
              <span>
                <b>{t.title}</b>
                <span>{t.desc}</span>
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
