import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  GraduationCap,
  Play,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { BookId, BookMeta, UnitSummary } from "../atlas/types";
import { useCourseProgress } from "../course/progress";
import { go, href, type Route } from "../lib/router";
import { cue } from "../lib/sound";
import { store, useStore, type LessonProgress } from "../store/store";
import { Ring } from "../ui/Ring";
import { BookEntries, jpLibraryOf, LangTools } from "../hub/BookHub";
import "../styles/nce.css";
import "../styles/compact-books.css";

type UnitStatusFilter = "all" | "new" | "learning" | "done";

const STATUS_FILTERS: { id: UnitStatusFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "new", label: "未学" },
  { id: "learning", label: "学习中" },
  { id: "done", label: "已完成" },
];

// 1–4 新概念英语，5–10 标准日本语（初级上 … 高级下）。
const BOOK_TONES = ["sage", "sky", "ochre", "terra"];
const BOOK_NUMERAL: Record<BookId, string> = {
  1: "I",
  2: "II",
  3: "III",
  4: "IV",
  5: "初级 上",
  6: "初级 下",
  7: "中级 上",
  8: "中级 下",
  9: "高级 上",
  10: "高级 下",
};
const toneOf = (id: BookId) => BOOK_TONES[(id - 1) % BOOK_TONES.length];

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function unitStatusOf(lp: LessonProgress | undefined): Exclude<UnitStatusFilter, "all"> {
  if (!lp) return "new";
  return lp.status === "done" ? "done" : "learning";
}

function matchesUnitQuery(u: UnitSummary, q: string): boolean {
  if (!q) return true;
  const norm = q.trim().toLowerCase();
  if (!norm) return true;
  if (String(u.num) === norm || String(u.lessonFrom) === norm || String(u.lessonTo) === norm) return true;
  if (u.lessonLabel.toLowerCase().includes(norm)) return true;
  if (u.titleEn.toLowerCase().includes(norm)) return true;
  if (u.titleZh.toLowerCase().includes(norm)) return true;
  if (u.id.toLowerCase().includes(norm)) return true;
  return false;
}

export function BooksPage({ route }: { route: Extract<Route, { page: "books" }> }) {
  const atlas = useAtlas();
  const { progress } = useCourseProgress();
  const settings = useStore((s) => s.settings);

  const selectedBookId: BookId = route.book ?? settings.activeBook ?? 1;
  const [q, setQ] = useState(route.q ?? "");
  const deferredQ = useDeferredValue(q);
  const [statusFilter, setStatusFilter] = useState<UnitStatusFilter>("all");

  // Sync search input if route.q changes externally
  useEffect(() => {
    if (route.q !== undefined) setQ(route.q);
  }, [route.q]);

  // Keep activeBook synced if user navigated directly via URL #/books/3
  useEffect(() => {
    if (route.book && route.book !== settings.activeBook) {
      store.settings({ activeBook: route.book });
    }
  }, [route.book, settings.activeBook]);

  const bookStats = useMemo(() => {
    const map = new Map<
      BookId,
      { total: number; done: number; learning: number; nextUnit: UnitSummary | undefined; lastUnit: UnitSummary | undefined }
    >();
    for (const book of atlas.books) {
      const units = atlas.unitsByBook.get(book.id) ?? [];
      const lessons = progress.lessons;
      let done = 0;
      let learning = 0;
      let firstUnfinished: UnitSummary | undefined;
      let latestStudied: { unit: UnitSummary; at: number } | undefined;

      for (const u of units) {
        const lp = lessons[u.id];
        if (lp?.status === "done") {
          done++;
        } else {
          if (!firstUnfinished) firstUnfinished = u;
          if (lp?.status === "learning") learning++;
        }
        if (lp && (!latestStudied || lp.lastAt > latestStudied.at)) {
          latestStudied = { unit: u, at: lp.lastAt };
        }
      }
      let nextUnit: UnitSummary | undefined;
      if (latestStudied && lessons[latestStudied.unit.id]?.status !== "done") {
        nextUnit = latestStudied.unit;
      } else {
        const latestNum = latestStudied?.unit.num;
        if (latestNum !== undefined) {
          nextUnit = units.find((u) => u.num > latestNum && lessons[u.id]?.status !== "done");
        }
        nextUnit = nextUnit ?? firstUnfinished ?? units[0];
      }
      map.set(book.id, {
        total: units.length,
        done,
        learning,
        nextUnit,
        lastUnit: latestStudied?.unit,
      });
    }
    return map;
  }, [atlas.books, atlas.unitsByBook, progress.lessons]);

  const activeBook: BookMeta | undefined = atlas.booksById.get(selectedBookId) ?? atlas.books[0];
  const activeUnits = useMemo(
    () => (activeBook ? (atlas.unitsByBook.get(activeBook.id) ?? []) : []),
    [atlas.unitsByBook, activeBook],
  );
  const activeStat = activeBook ? bookStats.get(activeBook.id) : undefined;

  const statusCounts = useMemo(() => {
    const counts = { all: activeUnits.length, new: 0, learning: 0, done: 0 };
    for (const u of activeUnits) {
      const st = unitStatusOf(progress.lessons[u.id]);
      counts[st]++;
    }
    return counts;
  }, [activeUnits, progress.lessons]);

  const filteredUnits = useMemo(() => {
    return activeUnits.filter((u) => {
      if (statusFilter !== "all" && unitStatusOf(progress.lessons[u.id]) !== statusFilter) {
        return false;
      }
      return matchesUnitQuery(u, deferredQ);
    });
  }, [activeUnits, statusFilter, deferredQ, progress.lessons]);

  const groupedUnits = useMemo(() => {
    if (!activeBook) return [];
    const groups = activeBook.groups ?? [];
    if (!groups.length) {
      return filteredUnits.length
        ? [{ id: "all", title: "全部课程", note: undefined as string | undefined, units: filteredUnits, totalInGroup: activeUnits.length, doneInGroup: activeStat?.done ?? 0 }]
        : [];
    }

    const assigned = new Set<string>();
    const sections: {
      id: string;
      title: string;
      note?: string;
      units: UnitSummary[];
      totalInGroup: number;
      doneInGroup: number;
    }[] = [];

    for (const g of groups) {
      const allInGroup = activeUnits.filter((u) => u.num >= g.from && u.num <= g.to);
      const visible = filteredUnits.filter((u) => u.num >= g.from && u.num <= g.to);
      for (const u of allInGroup) assigned.add(u.id);
      if (visible.length === 0) continue;
      const doneInGroup = allInGroup.reduce((acc, u) => acc + (progress.lessons[u.id]?.status === "done" ? 1 : 0), 0);
      sections.push({
        id: g.id,
        title: g.title,
        note: g.note,
        units: visible,
        totalInGroup: allInGroup.length,
        doneInGroup,
      });
    }

    const rest = filteredUnits.filter((u) => !assigned.has(u.id));
    if (rest.length) {
      const doneRest = rest.reduce((acc, u) => acc + (progress.lessons[u.id]?.status === "done" ? 1 : 0), 0);
      sections.push({
        id: "other",
        title: "其他课程",
        units: rest,
        totalInGroup: rest.length,
        doneInGroup: doneRest,
      });
    }
    return sections;
  }, [activeBook, activeUnits, filteredUnits, activeStat, progress.lessons]);

  const selectBook = (id: BookId) => {
    if (settings.sfx) void cue("tap");
    store.settings({ activeBook: id });
    go({ page: "books", book: id });
  };

  if (!activeBook) {
    return (
      <div className="page">
        <p className="muted">课程目录加载中…</p>
      </div>
    );
  }

  const tone = toneOf(activeBook.id);
  const isJa = activeBook.lang === "ja";
  const shelf = atlas.books.filter((book) => (book.lang === "ja") === isJa);
  const completionRatio = activeStat && activeStat.total > 0 ? activeStat.done / activeStat.total : 0;
  const completionPct = Math.round(completionRatio * 100);
  const continueUnit = activeStat?.nextUnit;
  const firstLesson = activeUnits.find((u) => u.lessonId)?.lessonId;
  const library = jpLibraryOf(activeBook.id);

  return (
    <div className="page nce-books-page compact-books">
      <header className="page-head nce-books-head">
        <div className="compact-head-row">
          <div className="compact-head-copy">
            <div className="eyebrow">
              <GraduationCap size={14} strokeWidth={2} /> {isJa ? "标准日本语六册 · 初级到高级" : "新概念英语全四册 · 阶梯课程体系"}
            </div>
            <h1 className="display">
              {isJa ? "标日六册目录" : "四册教材目录"}{" "}
              <small>
                {shelf.reduce((n, b) => n + b.unitCount, 0)} 单元 · 逐句点读与精讲
              </small>
            </h1>
          </div>
          <div className="segmented compact-lang" role="group" aria-label="切换语言">
            {[
              ["en", "新概念英语", 1],
              ["ja", "标准日本语", 5],
            ].map(([lang, label, first]) => (
              <button
                key={lang as string}
                type="button"
                className={(lang === "ja") === isJa ? "is-on" : ""}
                onClick={() => {
                  if ((lang === "ja") === isJa) return;
                  const last = progress.lastUnitId ? atlas.unitsById.get(progress.lastUnitId) : undefined;
                  const lastBook = last && (atlas.booksById.get(last.book)?.lang === "ja") === (lang === "ja") ? last.book : undefined;
                  selectBook(lastBook ?? (first as number));
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Compact shelf switch: progress stays visible without pushing the lesson list down */}
      <div
        className={`compact-book-tabs ${isJa ? "is-ja" : "is-en"}`}
        role="group"
        aria-label="切换册次"
      >
        {shelf.map((book) => {
          const st = bookStats.get(book.id);
          const total = st?.total ?? book.unitCount;
          const done = st?.done ?? 0;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          const isSelected = book.id === activeBook.id;
          const bTone = toneOf(book.id);
          const shortLabel =
            book.lang === "ja"
              ? (book.title.split("·").pop() ?? book.title).trim()
              : book.title.replace("新概念英语", "");

          return (
            <button
              key={book.id}
              type="button"
              className={`compact-book-tab tone-${bTone} ${isSelected ? "is-active" : ""}`}
              onClick={() => selectBook(book.id)}
              aria-pressed={isSelected}
              aria-label={`${book.title}，${book.cefrBand}，完成课文 ${done}/${total}，${pct}%`}
            >
              <span className="compact-book-tab-head">
                <span className="compact-book-tab-name" aria-hidden="true">{shortLabel}</span>
                <span className="compact-book-tab-pct" aria-hidden="true">{pct}%</span>
              </span>
              <span className="compact-bar" aria-hidden="true">
                <i style={{ width: `${pct}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact active-book strip: keeps the continue action and progress at hand */}
      <section className={`compact-active tone-${tone}`} aria-label={`当前教材：${activeBook.title}`}>
        <div className="compact-active-copy">
          <strong className="compact-active-title">{activeBook.title}</strong>
          <span className="compact-active-meta">
            {activeBook.cefrBand} · 完成课文 {activeStat?.done ?? 0}/{activeStat?.total ?? activeBook.unitCount}
          </span>
        </div>
        {continueUnit && (
          <a
            className="btn btn-primary compact-active-cta"
            href={href({ page: "lesson", id: continueUnit.id })}
          >
            <Play size={14} fill="currentColor" />
            {activeStat?.done === 0 && activeStat?.learning === 0
              ? `从第一课开始 · ${continueUnit.lessonLabel}`
              : `继续学习 · ${continueUnit.lessonLabel}`}
          </a>
        )}
      </section>

      {/* Long book cards, intro and promo stay folded inside the textbook switcher */}
      <details className="compact-switch">
        <summary className="compact-switch-summary">
          <ChevronDown size={16} className="compact-switch-chev" aria-hidden="true" />
          <span className="compact-switch-label">
            切换教材
            <span className="compact-switch-hint">书卡、进度与介绍</span>
          </span>
        </summary>
        <div className="compact-switch-body">
          <p className="lede compact-intro">
            {isJa
              ? "从五十音后的第一课到高级读解，逐句原声点读、中文句意与语法用词精讲；每课都有整课工坊卡牌对战，需要句法推导或造句时，一键进入逐句深度解析与造句练习。"
              : "从零基础日常对话到地道原版议论文，按册系统精读。每一课内置双语逐句同步点读、跟读倒计时、句子听写、FSRS 词汇联动与整课工坊卡牌对战，并可进入逐句深度解析、语法索引与造句练习。"}
          </p>

          <section className="nce-book-grid" aria-label="册次详情">
            {shelf.map((book) => {
              const st = bookStats.get(book.id);
              const total = st?.total ?? book.unitCount;
              const done = st?.done ?? 0;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              const isSelected = book.id === activeBook.id;
              const isLastActiveBook =
                progress.lastUnitId && atlas.unitsById.get(progress.lastUnitId)?.book === book.id;
              const bTone = toneOf(book.id);

              return (
                <button
                  key={book.id}
                  type="button"
                  className={`nce-book-card tone-${bTone} ${isSelected ? "is-active" : ""}`}
                  onClick={() => selectBook(book.id)}
                  aria-pressed={isSelected}
                >
                  <div className="nce-book-card-top">
                    <span className="nce-book-numeral" aria-hidden="true">
                      {book.lang === "ja" ? BOOK_NUMERAL[book.id] : `BOOK ${BOOK_NUMERAL[book.id]}`}
                    </span>
                    <span className={`chip chip-level nce-cefr-badge tone-${bTone}`}>
                      {book.cefrBand}
                    </span>
                  </div>

                  <div className="nce-book-titles">
                    <h2 className="nce-book-title">{book.title}</h2>
                    <p className="nce-book-en" lang="en">
                      {book.enTitle}
                    </p>
                    <p className="nce-book-sub">{book.zhSubtitle}</p>
                  </div>

                  <div className="nce-book-meta">
                    <span>
                      {book.unitCount} 单元
                      {book.lessonTotal > book.unitCount ? ` (${book.lessonTotal}课)` : ""}
                    </span>
                    {book.vocabCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{book.vocabCount} 核心词</span>
                      </>
                    )}
                  </div>

                  <div className="nce-book-prog">
                    <div className="nce-book-prog-head">
                      <span>
                        完成课文 <b>{done}</b> / {total}
                      </span>
                      <span className="nce-book-pct">{pct}%</span>
                    </div>
                    <div className="nce-bar" aria-hidden="true">
                      <i style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <div className="nce-book-foot">
                    {isSelected ? (
                      <span className="nce-book-indicator is-current">
                        <Sparkles size={13} /> 当前浏览 · 继续学习
                      </span>
                    ) : isLastActiveBook ? (
                      <span className="nce-book-indicator">
                        <Play size={12} /> 上次在学
                      </span>
                    ) : (
                      <span className="nce-book-indicator is-idle">
                        切换本册 <ArrowRight size={13} />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </section>

          <section className={`nce-book-banner tone-${tone}`} aria-label={activeBook.title}>
            <div className="nce-book-banner-main">
              <div className="nce-book-banner-chips">
                <span className={`chip chip-level nce-cefr-badge tone-${tone}`}>
                  {activeBook.level} · {activeBook.cefrBand}
                </span>
                <span className="chip">{activeBook.unitCount} 单元</span>
                {activeBook.vocabCount > 0 && <span className="chip">{activeBook.vocabCount} 核心词汇</span>}
                {library && (
                  <span className="chip">
                    原书 {library.lessonCount} 课 · {library.sentenceCount} 处逐句讲解
                  </span>
                )}
                {activeStat && activeStat.learning > 0 && (
                  <span className="chip chip-status">{activeStat.learning} 课进行中</span>
                )}
              </div>
              <h2 className="nce-book-banner-title">
                {activeBook.title}
                <span className="nce-book-banner-en" lang="en">
                  {activeBook.enTitle}
                </span>
              </h2>
              <p className="nce-book-banner-desc">{activeBook.description}</p>
              {continueUnit && (
                <div className="nce-book-banner-actions">
                  <a
                    href={href({ page: "lesson", id: continueUnit.id })}
                    className="btn btn-primary"
                  >
                    <Play size={16} fill="currentColor" />
                    {activeStat?.done === 0 && activeStat?.learning === 0
                      ? `从第一课开始 · ${continueUnit.lessonLabel}`
                      : `继续学习 · ${continueUnit.lessonLabel}`}
                    <ArrowRight size={16} />
                  </a>
                  <span className="nce-book-continue-title" lang="en">
                    {continueUnit.titleEn}
                    {continueUnit.titleZh ? ` · ${continueUnit.titleZh}` : ""}
                  </span>
                </div>
              )}
              <BookEntries book={activeBook.id} firstLesson={firstLesson} />
            </div>

            <div className="nce-book-banner-ring">
              <Ring value={completionRatio} size={116} stroke={8} tone={tone}>
                <div className="nce-ring-inner">
                  <strong>{completionPct}%</strong>
                  <span>
                    {activeStat?.done ?? 0}/{activeStat?.total ?? activeBook.unitCount}
                  </span>
                </div>
              </Ring>
              <span className="nce-ring-caption">本册完成度</span>
            </div>
          </section>

          {/* Cross-link to Modern Family Album USA spoken English course */}
          {!isJa && (
            <a className="nce-spoken-banner" href="#/spoken">
              <div className="nce-spoken-banner-copy">
                <span className="nce-spoken-banner-kicker">
                  <Sparkles size={13} strokeWidth={2.2} /> 现代口语剧 · 全新上线
                </span>
                <strong>现代版走遍美国 · Brooklyn Days</strong>
                <span>54 集 · 10 幕高能剧情 · 10 种真实口音原声 · 含连读精讲与开口操练</span>
              </div>
              <span className="btn btn-primary nce-spoken-banner-cta">
                进入口语剧场 <ArrowRight size={15} />
              </span>
            </a>
          )}
        </div>
      </details>

      {/* Filter bar */}
      <section className="nce-books-toolbar" aria-label="筛选课程">
        <div className="nce-search-box">
          <Search size={16} className="nce-search-ico" aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索课号、英文标题或中文标题…"
            aria-label="搜索本册课程"
          />
          {q && (
            <button
              type="button"
              className="nce-search-clear"
              onClick={() => setQ("")}
              aria-label="清空搜索"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="chips" role="group" aria-label="按学习状态筛选">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip-btn ${statusFilter === f.id ? "is-on" : ""}`}
              onClick={() => setStatusFilter(f.id)}
              aria-pressed={statusFilter === f.id}
            >
              {f.label}
              <span className="nce-chip-count">{statusCounts[f.id]}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Grouped unit catalog */}
      {groupedUnits.length === 0 ? (
        <div className="nce-empty">
          <BookOpen size={30} strokeWidth={1.6} />
          <h3>没有匹配的课程</h3>
          <p className="muted">
            {q ? `在${activeBook.title}中未找到包含「${q}」的课文。` : "当前筛选条件下暂无课程。"}
          </p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setQ("");
              setStatusFilter("all");
            }}
          >
            重置筛选
          </button>
        </div>
      ) : (
        <div className="nce-groups">
          {groupedUnits.map((sec) => (
            <section key={sec.id} className="nce-group">
              <div className="nce-group-head">
                <div>
                  <h3 className="nce-group-title">{sec.title}</h3>
                  {sec.note && <p className="nce-group-note">{sec.note}</p>}
                </div>
                <span className="nce-group-stat">
                  完成课文 <b>{sec.doneInGroup}</b> / {sec.totalInGroup}
                </span>
              </div>

              <div className="nce-unit-grid">
                {sec.units.map((unit) => {
                  const lp = progress.lessons[unit.id];
                  const status = unitStatusOf(lp);
                  const isRecent = progress.lastUnitId === unit.id;

                  return (
                    <a
                      key={unit.id}
                      href={href({ page: "lesson", id: unit.id })}
                      className={`nce-unit-card is-${status} ${isRecent ? "is-recent" : ""}`}
                    >
                      <div className="nce-unit-top">
                        <span className="nce-unit-label">{unit.lessonLabel}</span>
                        <span className={`nce-unit-status is-${status}`}>
                          {status === "done" ? (
                            <>
                              <CheckCircle2 size={13} /> 已完成
                            </>
                          ) : status === "learning" ? (
                            isRecent ? "上次学到" : "学习中"
                          ) : (
                            "未学"
                          )}
                        </span>
                      </div>

                      <div className="nce-unit-body">
                        <h4 className="nce-unit-en" lang="en">
                          {unit.titleEn}
                        </h4>
                        <p className="nce-unit-zh">{unit.titleZh}</p>
                      </div>

                      <div className="nce-unit-foot">
                        <span className="nce-unit-pill">
                          {unit.vocab.length} 词
                        </span>
                        {unit.hasNotes && (
                          <span className="nce-unit-pill is-notes">
                            <FileText size={11} /> 精讲
                          </span>
                        )}
                        {lp?.dictationBest !== undefined && (
                          <span className="nce-unit-pill is-dict">
                            听写 {lp.dictationBest}%
                          </span>
                        )}
                        <span className="nce-unit-dur">
                          <Clock size={12} /> {formatDuration(unit.duration)}
                        </span>
                      </div>
                    </a>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="compact-books-tools">
        <LangTools lang={isJa ? "ja" : "en"} />
      </div>
    </div>
  );
}
