import { BookOpen, Compass, GraduationCap, Headphones, Info, Keyboard, Moon, Search, Sun, User } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { AtlasContext } from "./atlas/context";
import { loadAtlas } from "./atlas/data";
import type { Atlas } from "./atlas/types";
import { APP_EN, APP_NAME, APP_TAGLINE, WORD_ATLAS_URL } from "./config";
import { stopAudio } from "./lib/audio";
import { openWord, useLocation } from "./lib/router";
import { Today } from "./pages/Today";
import { GlobalPlayer } from "./reader/extras/GlobalPlayer";
import { pauseCourseAudio } from "./reader/extras/playback";
import { store, useStore } from "./store/store";
import { AmbienceController, AmbiencePicker } from "./ui/Ambience";
import { Logo } from "./ui/Logo";
import { PageBoundary } from "./ui/PageBoundary";
import { Palette } from "./ui/Palette";
import { shouldShowSplash } from "./ui/splashState";
import { Toasts } from "./ui/Toast";

const BooksPage = lazy(() => import("./pages/Books").then((m) => ({ default: m.BooksPage })));
const LessonPage = lazy(() => import("./pages/Lesson").then((m) => ({ default: m.LessonPage })));
const ListenPage = lazy(() => import("./pages/Listen").then((m) => ({ default: m.ListenPage })));
const ShadowPage = lazy(() => import("./pages/Shadow").then((m) => ({ default: m.ShadowPage })));
const SpokenPage = lazy(() => import("./pages/Spoken").then((m) => ({ default: m.SpokenPage })));
const WorkshopPage = lazy(() => import("./pages/Workshop").then((m) => ({ default: m.WorkshopPage })));
const ReadPage = lazy(() => import("./pages/Read").then((m) => ({ default: m.ReadPage })));
const ComposePage = lazy(() => import("./pages/Compose").then((m) => ({ default: m.ComposePage })));
const GrammarPage = lazy(() => import("./pages/Grammar").then((m) => ({ default: m.GrammarPage })));
const GrammarMapPage = lazy(() => import("./pages/GrammarMap").then((m) => ({ default: m.GrammarMapPage })));
const BookmarksPage = lazy(() => import("./pages/Bookmarks").then((m) => ({ default: m.BookmarksPage })));
const IrregularPage = lazy(() => import("./pages/Irregular").then((m) => ({ default: m.IrregularPage })));
const KanaPage = lazy(() => import("./pages/jp/Kana").then((m) => ({ default: m.KanaPage })));
const KanjiPage = lazy(() => import("./pages/jp/Kanji").then((m) => ({ default: m.KanjiPage })));
const ExpressionsPage = lazy(() => import("./pages/jp/Expressions").then((m) => ({ default: m.ExpressionsPage })));
const JVocabPage = lazy(() => import("./pages/jp/JVocab").then((m) => ({ default: m.JVocabPage })));
const ReadingsPage = lazy(() => import("./pages/Readings").then((m) => ({ default: m.ReadingsPage })));
const AtlasPage = lazy(() => import("./pages/Atlas").then((m) => ({ default: m.AtlasPage })));
const WordPage = lazy(() => import("./pages/Word").then((m) => ({ default: m.WordPage })));
const About = lazy(() => import("./pages/About").then((m) => ({ default: m.About })));
const Learn = lazy(() => import("./pages/Learn").then((m) => ({ default: m.Learn })));
const Me = lazy(() => import("./pages/Me").then((m) => ({ default: m.Me })));
const Practice = lazy(() => import("./pages/Practice").then((m) => ({ default: m.Practice })));
const ReviewPage = lazy(() => import("./pages/Review").then((m) => ({ default: m.ReviewPage })));
const Splash = lazy(() => import("./ui/Splash").then((m) => ({ default: m.Splash })));

const NAV: { page: "today" | "books" | "spoken" | "atlas" | "practice" | "me"; label: string; icon: typeof Compass }[] = [
  { page: "today", label: "今日", icon: Compass },
  { page: "books", label: "课程", icon: GraduationCap },
  { page: "spoken", label: "口语", icon: Headphones },
  { page: "atlas", label: "词光", icon: BookOpen },
  { page: "practice", label: "练习", icon: Keyboard },
  { page: "me", label: "我的", icon: User },
];

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0D1120" : "#F6F1E7");
  }, [theme]);
  return theme;
}

export default function App() {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTheme();

  useEffect(() => {
    loadAtlas().then(
      (a) => {
        store.useDataset(a.id);
        setAtlas(a);
      },
      (e: Error) => setError(e.message),
    );
  }, []);

  if (error)
    return (
      <div className="boot">
        <Logo />
        <p>{error}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>
    );
  if (!atlas)
    return (
      <div className="boot" aria-busy="true">
        <Logo />
        <span className="spinner" />
      </div>
    );
  return (
    <AtlasContext.Provider value={atlas}>
      <Shell />
    </AtlasContext.Provider>
  );
}

function Shell() {
  const { route } = useLocation();
  const theme = useStore((s) => s.settings.theme);
  const activeBook = useStore((s) => s.settings.activeBook);
  const [palette, setPalette] = useState(false);
  const [splash, setSplash] = useState(shouldShowSplash);
  const focus = route.page === "learn" || route.page === "listen" || route.page === "shadow";

  useEffect(() => {
    if (route.page !== "today") setSplash(false);
  }, [route.page]);

  // 进入影子跟读：暂停课文引擎并停止其他音频；离开时不自动续播。
  useEffect(() => {
    if (route.page !== "shadow") return;
    pauseCourseAudio();
    stopAudio();
  }, [route.page]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "/" && !typing && !focus) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [focus]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [
    route.page,
    route.page === "lesson" || route.page === "word"
      ? route.id
      : route.page === "spoken"
        ? route.ep ?? ""
        : route.page === "listen" || route.page === "shadow"
          ? `${route.book}/${route.lesson}`
          : "",
  ]);

  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const navActive = (page: (typeof NAV)[number]["page"]) =>
    route.page === page ||
    (page === "practice" && route.page === "review") ||
    (page === "books" &&
      ["lesson", "listen", "shadow", "workshop", "read", "compose", "grammar", "grammar-map", "bookmarks", "irregular"].includes(route.page)) ||
    (page === "books" && route.page === "tool" && route.tool !== "readings" && route.tool !== "jvocab") ||
    (page === "atlas" && (route.page === "word" || (route.page === "tool" && (route.tool === "readings" || route.tool === "jvocab"))));
  const navHref = (page: (typeof NAV)[number]["page"]) =>
    page === "today" ? "#/" : page === "books" ? `#/books/${activeBook}` : `#/${page}`;

  return (
    <div className={`app ${focus ? "is-focus" : ""}`}>
      {!focus && (
        <header className="topbar">
          <a className="topbar-logo" href="#/" aria-label={`${APP_NAME} ${APP_EN} 首页`}>
            <Logo />
          </a>
          <nav className="topnav" aria-label="主导航">
            {NAV.map(({ page, label }) => (
              <a
                key={page}
                href={navHref(page)}
                className={navActive(page) ? "is-on" : ""}
                aria-current={navActive(page) ? "page" : undefined}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="topbar-tools">
            <button className="search-pill" onClick={() => setPalette(true)} aria-label="搜索课文或单词">
              <Search size={17} />
              <span>搜课文 / 单词</span>
              <kbd>⌘K</kbd>
            </button>
            <AmbiencePicker />
            <button
              className="icon-btn"
              onClick={() => store.settings({ theme: dark ? "light" : "dark" })}
              aria-label={dark ? "切换到浅色" : "切换到深色"}
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <a className="icon-btn hide-sm" href="#/about" aria-label="关于与致谢" title="关于与致谢">
              <Info size={19} />
            </a>
          </div>
        </header>
      )}

      <main className="main" id="main">
        <PageBoundary key={route.page}>
          <Suspense
            fallback={
              <div className="boot" aria-busy="true">
                <span className="spinner" />
              </div>
            }
          >
            {route.page === "today" && <Today paused={splash} />}
            {route.page === "books" && <BooksPage route={route} />}
            {route.page === "lesson" && <LessonPage route={route} />}
            {route.page === "listen" && <ListenPage route={route} />}
            {route.page === "shadow" && <ShadowPage route={route} />}
            {route.page === "spoken" && <SpokenPage route={route} />}
            {route.page === "workshop" && <WorkshopPage route={route} />}
            {route.page === "read" && <ReadPage route={route} />}
            {route.page === "compose" && <ComposePage route={route} />}
            {route.page === "grammar" && <GrammarPage route={route} />}
            {route.page === "grammar-map" && <GrammarMapPage route={route} />}
            {route.page === "bookmarks" && <BookmarksPage route={route} />}
            {route.page === "irregular" && <IrregularPage route={route} />}
            {route.page === "tool" && route.tool === "kana" && <KanaPage route={route} />}
            {route.page === "tool" && route.tool === "kanji" && <KanjiPage route={route} />}
            {route.page === "tool" && route.tool === "expressions" && <ExpressionsPage route={route} />}
            {route.page === "tool" && route.tool === "jvocab" && <JVocabPage route={route} />}
            {route.page === "tool" && route.tool === "readings" && <ReadingsPage route={route} />}
            {route.page === "atlas" && <AtlasPage route={route} />}
            {route.page === "word" && <WordPage id={route.id} sense={route.sense} />}
            {route.page === "learn" && <Learn />}
            {route.page === "practice" && <Practice />}
            {route.page === "review" && <ReviewPage />}
            {route.page === "me" && <Me />}
            {route.page === "about" && <About />}
          </Suspense>
        </PageBoundary>
      </main>

      {!focus && route.page !== "lesson" && route.page !== "workshop" && route.page !== "read" && !(route.page === "spoken" && route.ep) && (
        <footer className="footer">
          <Logo compact />
          <p>
            {APP_TAGLINE} · 基于{" "}
            <a href={WORD_ATLAS_URL} target="_blank" rel="noreferrer">
              Word Atlas
            </a>{" "}
            · <a href="#/about">关于</a>
          </p>
        </footer>
      )}

      {!focus && (
        <nav className="tabbar" aria-label="主导航">
          {NAV.map(({ page, label, icon: Icon }) => (
            <a
              key={page}
              href={navHref(page)}
              className={navActive(page) ? "is-on" : ""}
              aria-current={navActive(page) ? "page" : undefined}
            >
              <Icon size={21} strokeWidth={navActive(page) ? 2.1 : 1.7} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      )}

      <Palette open={palette} onClose={() => setPalette(false)} />
      {splash && (
        <Suspense fallback={null}>
          <Splash onDone={() => setSplash(false)} />
        </Suspense>
      )}
      <GlobalPlayer />
      <Toasts />
      <AmbienceController />
    </div>
  );
}

export { openWord };
