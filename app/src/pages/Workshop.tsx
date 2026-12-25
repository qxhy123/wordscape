import { ArrowLeft, BookOpen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { BookId } from "../atlas/types";
import { contentUrl, getLessonDataBase } from "../config";
import { href, type Route } from "../lib/router";
import "../styles/workshop.css";

// 整课工坊游戏引擎（public/workshop/workshop.js + workshop-3d.js，原生 JS）挂进言洲外壳：
// 数据来自私有课程包 lessons/w<册>.json，链接走 #/workshop/<册>/…。

interface WorkshopSentence {
  id: string;
  english?: string;
  japanese?: string;
  meaning?: string;
}
interface WorkshopLesson {
  id: string;
  number?: number;
  lessonNumbers?: number[];
  label?: string;
  title: string;
  paragraphs?: { kind?: string; sentences: WorkshopSentence[] }[];
}
interface WorkshopPayload {
  book: { title: string; volume: number; bookKey?: string; lang: "en" | "ja"; storageKey: string };
  catalog: WorkshopLesson[];
  lessons: Record<string, WorkshopLesson>;
  packs: Record<string, unknown>;
  audio: Record<string, string>;
}
interface Engine {
  init(ctx: Record<string, unknown>): void;
  render(opts: { id: string | null; stage?: string; isCurrent?: () => boolean }): Promise<void>;
  teardown(): void;
}
declare global {
  interface Window {
    NCEWorkshop?: Engine;
  }
}

const asset = (file: string) => `${import.meta.env.BASE_URL.replace(/\/+$/, "")}/workshop/${file}`;

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`无法加载 ${src}`));
    document.head.append(s);
  });
}

let enginePromise: Promise<Engine> | null = null;
function loadEngine(): Promise<Engine> {
  if (!enginePromise) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = asset("workshop.css");
    document.head.prepend(link); // 言洲主题覆盖（styles/workshop.css）需排在其后
    enginePromise = loadScript(asset("workshop-3d.js"))
      .then(() => loadScript(asset("workshop.js")))
      .then(() => {
        if (!window.NCEWorkshop) throw new Error("整课工坊引擎未正确加载。");
        return window.NCEWorkshop;
      });
    enginePromise.catch(() => {
      enginePromise = null;
      link.remove();
    });
  }
  return enginePromise;
}

const payloads = new Map<BookId, Promise<WorkshopPayload>>();
function loadPayload(book: BookId) {
  let p = payloads.get(book);
  if (!p) {
    p = fetch(`${getLessonDataBase()}/lessons/w${book}.json`).then((r) => {
      if (!r.ok) throw new Error(`整课工坊数据读取失败（HTTP ${r.status}）。请在「我的 → 资源源」确认课程资源地址。`);
      return r.json() as Promise<WorkshopPayload>;
    });
    p.catch(() => payloads.delete(book));
    payloads.set(book, p);
  }
  return p;
}

// 引擎把事件绑在宿主元素上，只能绑定一次：整个会话复用同一个宿主，进出页面时挂载 / 卸下。
let host: HTMLDivElement | null = null;
let initedBook: BookId | null = null;

const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

function engineContext(book: BookId, data: WorkshopPayload, content: HTMLDivElement, unitOf: (lessonId: string) => string | undefined) {
  const ja = data.book.lang === "ja";
  const need = <T,>(map: Record<string, T>, id: string, what: string) =>
    map[id] ? Promise.resolve(map[id]) : Promise.reject(new Error(`本册没有 ${id} 的${what}。`));
  return {
    book: { title: data.book.title, volume: data.book.volume, bookId: data.book.bookKey },
    catalog: data.catalog,
    content,
    loadLesson: (id: string) => need(data.lessons, id, "课文"),
    loadWorkshop: (id: string) => need(data.packs, id, "工坊数据"),
    lessonLabel: (l: WorkshopLesson) =>
      ja ? l.label || `第${l.number}课` : l.lessonNumbers?.join("–") || String(l.number),
    // 牌桌上的「📖 精读」回到言洲的课文页。
    lessonURL: (id: string) => {
      const unit = unitOf(id);
      return unit ? href({ page: "lesson", id: unit }) : href({ page: "books", book });
    },
    escape: escapeHtml,
    lang: data.book.lang,
    bookKey: data.book.bookKey ?? data.book.volume,
    storageKey: data.book.storageKey,
    artBase: asset("art/"),
    hashBase: `#/workshop/${book}`,
    audioFor: (s: WorkshopSentence) => (data.audio[s.id] ? contentUrl(data.audio[s.id]) : null),
  };
}

export function WorkshopPage({ route }: { route: Extract<Route, { page: "workshop" }> }) {
  const atlas = useAtlas();
  const slot = useRef<HTMLDivElement>(null);
  // 已为哪一册完成 init；与路由册别一致才渲染，避免切册时用上一册的上下文。
  const [readyBook, setReadyBook] = useState<BookId | null>(initedBook);
  const ready = readyBook === route.book;
  const [error, setError] = useState<string | null>(null);
  const book = atlas.booksById.get(route.book);
  const unit = route.id ? atlas.unitsByBook.get(route.book)?.find((u) => u.lessonId === route.id) : undefined;
  const inBattle = Boolean(route.id && !["review", "gauntlet", "blitz", "endless"].includes(route.id));

  // 挂载宿主；离开页面时结束对局、停音频并卸下。
  useEffect(() => {
    host ??= Object.assign(document.createElement("div"), { className: "yz-workshop" });
    slot.current?.append(host);
    return () => {
      window.NCEWorkshop?.teardown();
      host?.remove();
    };
  }, []);

  // 切换册别时重设引擎上下文（同一宿主只绑定一次事件）。
  useEffect(() => {
    let live = true;
    setError(null);
    Promise.all([loadEngine(), loadPayload(route.book)]).then(
      ([engine, data]) => {
        if (!live || !host) return;
        if (initedBook !== route.book) {
          const units = atlas.unitsByBook.get(route.book) ?? [];
          engine.init(engineContext(route.book, data, host, (id) => units.find((u) => u.lessonId === id)?.id));
          initedBook = route.book;
        }
        setReadyBook(route.book);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [atlas, route.book]);

  useEffect(() => {
    if (!ready || !window.NCEWorkshop) return;
    let live = true;
    window.NCEWorkshop.render({ id: route.id ?? null, stage: route.stage || "overview", isCurrent: () => live });
    return () => {
      live = false;
    };
  }, [ready, route.id, route.stage]);

  return (
    <div className={`workshop-page${inBattle ? " is-battle" : ""}`}>
      <div className="workshop-bar">
        <a className="workshop-crumb" href={unit ? href({ page: "lesson", id: unit.id }) : href({ page: "books", book: route.book })}>
          <ArrowLeft size={15} />
          <span>{unit ? `回到 ${unit.lessonLabel} 精读` : `${book?.title ?? "课程"}目录`}</span>
        </a>
        <span className="workshop-title">
          <BookOpen size={14} />
          {book?.title} · 整课工坊
        </span>
      </div>
      {error && (
        <div className="workshop-error card">
          <h2>整课工坊读取失败</h2>
          <p>{error}</p>
        </div>
      )}
      {!ready && !error && (
        <div className="boot" aria-busy="true">
          <span className="spinner" />
        </div>
      )}
      <div ref={slot} hidden={!ready || Boolean(error)} />
    </div>
  );
}
