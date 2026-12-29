import { useSyncExternalStore } from "react";
import type { BookId } from "../atlas/types";
import { transition } from "./motion";

export type SpokenTab = "script" | "roleplay" | "drills" | "expressions" | "culture";
export type ReadView = "grammar" | "wording" | "usage";
/** 自带子路由的工具页：rest 为路径剩余段，params 为查询参数，由各页面自行解释。 */
export type ToolId = "kana" | "kanji" | "expressions" | "jvocab" | "readings";
const TOOLS: ToolId[] = ["kana", "kanji", "expressions", "jvocab", "readings"];

export type Route =
  | { page: "today" }
  | { page: "books"; book?: BookId; q?: string }
  | { page: "lesson"; id: string; tab?: "read" | "vocab" | "notes" | "dictation" }
  /** 独立听力页：book 为 1–10，lesson 为课程课号（L01）。 */
  | { page: "listen"; book: BookId; lesson: string }
  /** 影子跟读页：book 为 1–10，lesson 为课程课号（L01），s 定位到句子。 */
  | { page: "shadow"; book: BookId; lesson: string; s?: string }
  | { page: "spoken"; ep?: string; tab?: SpokenTab }
  /** 整课工坊：id 为原阅读器课号（L05）或 review / blitz / gauntlet / endless；缺省为讨伐地图。 */
  | { page: "workshop"; book: BookId; id?: string; stage?: string }
  /** 逐句深度解析：s 定位到句子，p 定位到段落；note 为用法注释序号。 */
  | {
      page: "read";
      book: BookId;
      lesson: string;
      s?: string;
      p?: string;
      view?: ReadView;
      note?: number;
      tag?: string;
      topic?: string;
    }
  /** 造句练习：缺省 lesson 为本册练习目录。 */
  | { page: "compose"; book: BookId; lesson?: string }
  /** 语法索引：tag 为语法标签，topic 为语法专题。 */
  | { page: "grammar"; book: BookId; tag?: string; topic?: string }
  | { page: "grammar-map"; lang: "en" | "ja" }
  | { page: "bookmarks"; review?: boolean; lang?: "en" | "ja" }
  | { page: "irregular"; verb?: string }
  | { page: "tool"; tool: ToolId; rest: string[]; params: Record<string, string> }
  | { page: "atlas"; topic?: string; level?: string; q?: string; view?: string }
  | { page: "learn" }
  | { page: "practice" }
  | { page: "review" }
  | { page: "me" }
  | { page: "about" }
  /** sense：从课文打开时文中所用的词义（0 起）。 */
  | { page: "word"; id: string; sense?: number };

export interface Location {
  route: Route;
  word: string | null;
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function parse(hash: string): Location {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  const word = params.get("w");
  const seg = path.split("/").filter(Boolean);
  let route: Route = { page: "today" };
  if (seg[0] === "books") {
    const rawBook = seg[1] || params.get("book");
    const n = rawBook ? Number(rawBook) : NaN;
    const book: BookId | undefined = Number.isInteger(n) && n >= 1 && n <= 10 ? n : undefined;
    route = { page: "books", book, q: params.get("q") || undefined };
  } else if (seg[0] === "lesson" && seg[1]) {
    const rawTab = params.get("tab");
    const tab = rawTab === "read" || rawTab === "vocab" || rawTab === "notes" || rawTab === "dictation" ? rawTab : undefined;
    route = { page: "lesson", id: safeDecode(seg[1]), tab };
  } else if (seg[0] === "listen" && seg[1] && seg[2]) {
    const n = Number(seg[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 10) route = { page: "listen", book: n, lesson: safeDecode(seg[2]) };
  } else if (seg[0] === "shadow" && seg[1] && seg[2]) {
    const n = Number(seg[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 10)
      route = { page: "shadow", book: n, lesson: safeDecode(seg[2]), s: params.get("s") || undefined };
  } else if ((seg[0] === "read" || seg[0] === "compose" || seg[0] === "grammar") && seg[1]) {
    const n = Number(seg[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 10) {
      const lesson = seg[2] ? safeDecode(seg[2]) : undefined;
      if (seg[0] === "read" && lesson) {
        const v = params.get("view");
        const note = Number(params.get("note"));
        route = {
          page: "read",
          book: n,
          lesson,
          s: params.get("s") || undefined,
          p: params.get("p") || undefined,
          view: v === "grammar" || v === "wording" || v === "usage" ? v : undefined,
          note: Number.isInteger(note) && note > 0 ? note : undefined,
          tag: params.get("tag") || undefined,
          topic: params.get("topic") || undefined,
        };
      } else if (seg[0] === "compose") route = { page: "compose", book: n, lesson };
      else if (seg[0] === "grammar")
        route = { page: "grammar", book: n, tag: params.get("tag") || undefined, topic: params.get("topic") || undefined };
    }
  } else if (seg[0] === "grammar-map") {
    route = { page: "grammar-map", lang: seg[1] === "ja" ? "ja" : "en" };
  } else if (seg[0] === "bookmarks") {
    const review = seg[1] === "review";
    const rawLang = params.get("lang");
    const lang = rawLang === "en" || rawLang === "ja" ? rawLang : undefined;
    route = { page: "bookmarks", review, ...(review && lang ? { lang } : {}) };
  } else if (seg[0] === "irregular") {
    route = { page: "irregular", verb: seg[1] ? safeDecode(seg[1]) : undefined };
  } else if (TOOLS.includes(seg[0] as ToolId)) {
    const p: Record<string, string> = {};
    params.forEach((v, k) => {
      if (k !== "w") p[k] = v;
    });
    route = { page: "tool", tool: seg[0] as ToolId, rest: seg.slice(1).map(safeDecode), params: p };
  } else if (seg[0] === "workshop" && seg[1]) {
    const n = Number(seg[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 10)
      route = { page: "workshop", book: n, id: seg[2] ? safeDecode(seg[2]) : undefined, stage: params.get("stage") || undefined };
  } else if (seg[0] === "spoken") {
    const rawTab = params.get("tab");
    const tab =
      rawTab === "script" || rawTab === "roleplay" || rawTab === "drills" || rawTab === "expressions" || rawTab === "culture"
        ? rawTab
        : undefined;
    route = { page: "spoken", ep: seg[1] ? safeDecode(seg[1]) : undefined, tab };
  } else if (seg[0] === "atlas") {
    route = {
      page: "atlas",
      topic: params.get("topic") || undefined,
      level: params.get("level") || undefined,
      q: params.get("q") || undefined,
      view: params.get("view") || undefined,
    };
  } else if (seg[0] === "learn") route = { page: "learn" };
  else if (seg[0] === "practice") route = { page: "practice" };
  else if (seg[0] === "review") route = { page: "review" };
  else if (seg[0] === "me") route = { page: "me" };
  else if (seg[0] === "about") route = { page: "about" };
  else if (seg[0] === "w" && seg[1]) {
    const sense = Number(params.get("s"));
    return {
      route: { page: "word", id: safeDecode(seg[1]), ...(params.has("s") && Number.isInteger(sense) && sense >= 0 ? { sense } : {}) },
      word: null,
    };
  }
  if (word) return { route: { page: "word", id: word }, word: null };
  return { route, word: null };
}

export function href(route: Route, word?: string | null) {
  const params = new URLSearchParams();
  let base = "#/";
  if (route.page === "books") {
    base = route.book ? `#/books/${route.book}` : "#/books";
    if (route.q) params.set("q", route.q);
  } else if (route.page === "lesson") {
    base = `#/lesson/${encodeURIComponent(route.id)}`;
    if (route.tab && route.tab !== "read") params.set("tab", route.tab);
  } else if (route.page === "listen") {
    base = `#/listen/${route.book}/${encodeURIComponent(route.lesson)}`;
  } else if (route.page === "shadow") {
    base = `#/shadow/${route.book}/${encodeURIComponent(route.lesson)}`;
    if (route.s) params.set("s", route.s);
  } else if (route.page === "read") {
    base = `#/read/${route.book}/${encodeURIComponent(route.lesson)}`;
    for (const k of ["s", "p", "view", "tag", "topic"] as const) if (route[k]) params.set(k, route[k] as string);
    if (route.note) params.set("note", String(route.note));
  } else if (route.page === "compose") {
    base = `#/compose/${route.book}${route.lesson ? `/${encodeURIComponent(route.lesson)}` : ""}`;
  } else if (route.page === "grammar") {
    base = `#/grammar/${route.book}`;
    if (route.tag) params.set("tag", route.tag);
    if (route.topic) params.set("topic", route.topic);
  } else if (route.page === "grammar-map") {
    base = `#/grammar-map/${route.lang}`;
  } else if (route.page === "bookmarks") {
    base = route.review ? "#/bookmarks/review" : "#/bookmarks";
    if (route.review && route.lang) params.set("lang", route.lang);
  } else if (route.page === "irregular") {
    base = route.verb ? `#/irregular/${encodeURIComponent(route.verb)}` : "#/irregular";
  } else if (route.page === "tool") {
    base = `#/${route.tool}${route.rest.map((s) => `/${encodeURIComponent(s)}`).join("")}`;
    for (const [k, v] of Object.entries(route.params)) params.set(k, v);
  } else if (route.page === "workshop") {
    base = `#/workshop/${route.book}${route.id ? `/${encodeURIComponent(route.id)}` : ""}`;
    if (route.stage) params.set("stage", route.stage);
  } else if (route.page === "spoken") {
    base = route.ep ? `#/spoken/${encodeURIComponent(route.ep)}` : "#/spoken";
    if (route.tab && route.tab !== "script") params.set("tab", route.tab);
  } else if (route.page === "atlas") {
    base = "#/atlas";
    if (route.topic) params.set("topic", route.topic);
    if (route.level) params.set("level", route.level);
    if (route.q) params.set("q", route.q);
    if (route.view) params.set("view", route.view);
  } else if (route.page === "word") {
    base = `#/w/${encodeURIComponent(route.id)}`;
    if (route.sense !== undefined) params.set("s", String(route.sense));
  } else if (route.page !== "today") {
    base = `#/${route.page}`;
  }
  if (word && route.page !== "word") params.set("w", word);
  const q = params.toString();
  return `${base}${q ? `?${q}` : ""}`;
}

let loc: Location = typeof location !== "undefined" ? parse(location.hash) : { route: { page: "today" }, word: null };
let latestHref = href(loc.route, loc.word);
let prevRoute: Route | null = null;
const subs = new Set<() => void>();

export const getPrevRoute = (): Route | null => prevRoute;

function syncLocation() {
  const next = parse(location.hash);
  const nextHref = href(next.route, next.word);
  if (nextHref === latestHref) return;
  latestHref = nextHref;
  const pageChange = next.route.page !== loc.route.page;
  if (loc.route.page !== "word" && next.route.page === "word") prevRoute = loc.route;
  const update = () => {
    loc = next;
    subs.forEach((f) => f());
  };
  if (pageChange && !next.word) transition(update);
  else update();
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", syncLocation);
  window.addEventListener("popstate", syncLocation);
}

export const useLocation = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => loc,
  );

export function go(route: Route, word?: string | null, replace = false) {
  const h = href(route, word);
  latestHref = h;
  if (loc.route.page !== "word" && route.page === "word") prevRoute = loc.route;
  if (replace) history.replaceState(null, "", h);
  else history.pushState(null, "", h);
  const next = parse(h);
  const pageChange = next.route.page !== loc.route.page;
  const update = () => {
    loc = next;
    subs.forEach((f) => f());
  };
  if (pageChange && !replace) transition(update);
  else update();
}

export const openWord = (id: string, sense?: number) =>
  go(sense === undefined ? { page: "word", id } : { page: "word", id, sense }, null);
export const currentLocation = () => loc;
