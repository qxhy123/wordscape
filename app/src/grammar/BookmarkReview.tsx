// 难句 SRS 复习：中译英 / 中译日主动召回，翻牌后逐词（日语逐字）Diff，1–4 评分排下次复习日。
import { ArrowLeft, ArrowRight, Eye, Lightbulb, RotateCcw, Turtle, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  allBookmarks,
  bookmarkKey,
  gradeBookmark,
  isBookmarkDue,
  readerState,
  REVIEW_INTERVALS,
  updateReaderState,
  type AnyBookmark,
  type JpBookmark,
  type NceBookmark,
} from "../course/readerState";
import { play } from "../lib/audio";
import { href } from "../lib/router";
import { cue } from "../lib/sound";
import { bookFull, bookmarkAudioUrl, bookmarkBook, bookmarkText, type Lang } from "./shared";
import { DiffView } from "./ui";

type Rating = 1 | 2 | 3 | 4;
interface Undo {
  item: AnyBookmark;
  index: number;
}

function buildQueue(lang: Lang | "all") {
  const all = allBookmarks(readerState()).filter((b) => lang === "all" || b.lang === lang);
  const due = all.filter(isBookmarkDue);
  return (due.length ? due : all).slice(0, 20);
}

/** 撤销评分：把复习字段恢复成评分前的快照。 */
function restore(snap: AnyBookmark) {
  const key = bookmarkKey(snap);
  updateReaderState((s) => {
    const list = (snap.lang === "ja" ? s.jpBookmarks : s.nceBookmarks) as (NceBookmark | JpBookmark)[] | undefined;
    const item = list?.find((b) => bookmarkKey({ ...b, lang: snap.lang } as AnyBookmark) === key);
    if (!item) return;
    item.step = snap.step;
    item.reps = snap.reps;
    item.due = snap.due;
    item.lastReview = snap.lastReview;
  });
}

const LANG_TABS: [Lang | "all", string][] = [
  ["all", "全部"],
  ["en", "英语"],
  ["ja", "日语"],
];

export function BookmarkReview({ lang: routeLang }: { lang?: Lang }) {
  const [lang, setLang] = useState<Lang | "all">(routeLang ?? "all");
  const [queue, setQueue] = useState(() => buildQueue(routeLang ?? "all"));
  const [index, setIndex] = useState(0);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [typed, setTyped] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [hint, setHint] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevRouteLang = useRef(routeLang);
  const item = queue[index];

  useEffect(() => {
    if (prevRouteLang.current === routeLang) return;
    prevRouteLang.current = routeLang;
    const next = routeLang ?? "all";
    setLang(next);
    setQueue(buildQueue(next));
    setIndex(0);
    setUndo(null);
  }, [routeLang]);

  const switchLang = (l: Lang | "all") => {
    setLang(l);
    setQueue(buildQueue(l));
    setIndex(0);
    setUndo(null);
  };
  useEffect(() => {
    setTyped("");
    setRevealed(false);
    setHint("");
    inputRef.current?.focus();
  }, [item]);

  const audio = item ? bookmarkAudioUrl(item) : null;
  const text = item ? bookmarkText(item) : "";
  const speak = (rate: number) => audio && void play(audio, text, "us", rate);
  const reveal = () => {
    if (revealed) return;
    setRevealed(true);
    cue("flip");
    speak(1);
  };
  const rate = (r: Rating) => {
    if (!item) return;
    setUndo({ item: allBookmarks(readerState()).find((b) => bookmarkKey(b) === bookmarkKey(item)) ?? item, index });
    gradeBookmark(item, r);
    cue(r <= 2 ? "wrong" : "correct");
    if (index + 1 >= queue.length) cue("complete");
    setIndex(index + 1);
  };
  const doUndo = () => {
    if (!undo) return;
    restore(undo.item);
    setIndex(undo.index);
    setUndo(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!item) return;
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        reveal();
        return;
      }
      if (typing || !revealed || e.metaKey || e.ctrlKey || e.altKey) return;
      if (["1", "2", "3", "4"].includes(e.key)) rate(Number(e.key) as Rating);
      else if (e.key.toLowerCase() === "r") speak(1);
      else if (e.key.toLowerCase() === "s") speak(0.8);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tabs = (
    <div className="segmented" role="group" aria-label="复习语种">
      {LANG_TABS.map(([k, label]) => (
        <button key={k} type="button" className={lang === k ? "is-on" : ""} onClick={() => switchLang(k)}>
          {label}
        </button>
      ))}
    </div>
  );
  const back = (
    <a className="link gr-back" href={href({ page: "bookmarks" })}>
      <ArrowLeft size={14} /> 返回难句收藏本
    </a>
  );
  if (!queue.length)
    return (
      <>
        {back}
        <div className="gr-review-top">{tabs}</div>
        <div className="nce-empty">
          <h3>难句主动召回复习</h3>
          <p>目前没有收藏的难句。先去课文中收藏几句精彩表达吧。</p>
        </div>
      </>
    );
  if (!item)
    return (
      <>
        {back}
        <section className="gr-card gr-review-done">
          <h1 className="gr-title">本轮难句复习完成</h1>
          <p>
            已完成 <strong>{queue.length}</strong> 条难句的主动召回，系统已按 D1/D3/D7/D14/D30 排好下次复习日期。
          </p>
          <div className="gr-actions">
            <a className="btn btn-primary" href={href({ page: "bookmarks" })}>
              返回难句收藏本
            </a>
            <button type="button" className="btn btn-ghost" onClick={() => switchLang(lang)}>
              <RotateCcw size={16} /> 再来一轮
            </button>
            {undo && (
              <button type="button" className="btn btn-ghost" onClick={doUndo}>
                ↩ 撤销上一题
              </button>
            )}
          </div>
        </section>
      </>
    );

  const step = Number(item.step) || 0;
  const last = REVIEW_INTERVALS.length - 1;
  const good = REVIEW_INTERVALS[Math.min(last, step + 1)];
  const easy = REVIEW_INTERVALS[Math.min(last, step + 2)];
  const isJa = item.lang === "ja";
  const book = bookmarkBook(item);
  const pct = Math.round((index / queue.length) * 100);
  return (
    <>
      <div className="gr-review-top">
        {back}
        <span className="muted">
          第 {index + 1} / {queue.length} 句
        </span>
        {tabs}
        {undo && (
          <button type="button" className="chip-btn" onClick={doUndo}>
            ↩ 撤销上一题
          </button>
        )}
      </div>
      <div className="nce-bar gr-review-bar" aria-label={`复习进度 ${pct}%`}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <h1 className="gr-title">{isJa ? "中译日主动召回" : "中译英主动召回"}</h1>
      <section className="gr-card gr-review-card">
        <p className="muted">
          {bookFull(book)} · {item.lessonId}
          {item.title ? ` · ${item.title}` : ""} · 已复习 {Number(item.reps) || 0} 次
        </p>
        <p className="gr-review-meaning">
          <span className="eyebrow">中文句意</span>
          {item.meaning}
        </p>
        <p className="muted">
          先在心里或下面输入框写出{isJa ? "日文" : "英文"}原句，按 <kbd>⌘/Ctrl+Enter</kbd> 翻牌核对，翻牌后按 <kbd>1–4</kbd> 快速打分。
        </p>
        <textarea
          ref={inputRef}
          className="gr-review-input"
          rows={3}
          lang={item.lang}
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={`可选：在这里输入你的${isJa ? "日文" : "英文"}回译，按 ⌘/Ctrl+Enter 翻牌并自动做逐${isJa ? "字" : "词"} Diff…`}
        />
        {!revealed && (
          <div className="gr-actions">
            <button type="button" className="btn btn-primary" onClick={reveal}>
              <Eye size={16} /> 翻牌核对原句
            </button>
            {!isJa && (
              <button type="button" className="btn btn-ghost" onClick={() => setHint(`提示：${text.split(/\s+/).slice(0, 3).join(" ")} …`)}>
                <Lightbulb size={16} /> 开头提示
              </button>
            )}
            {hint && <span className="muted">{hint}</span>}
          </div>
        )}
        {revealed && (
          <div className="gr-review-answer">
            {typed.trim() && <DiffView target={text} typed={typed} />}
            <p className="gr-review-text" lang={item.lang}>
              {text}
            </p>
            <div className="gr-actions">
              {audio && (
                <>
                  <button type="button" className="chip-btn" onClick={() => speak(1)}>
                    <Volume2 size={14} /> 听原句朗读 (R)
                  </button>
                  <button type="button" className="chip-btn" onClick={() => speak(0.8)}>
                    <Turtle size={14} /> 慢速 (S)
                  </button>
                </>
              )}
              <a className="link" href={href({ page: "read", book, lesson: item.lessonId, s: item.sentenceId })}>
                查看原句精讲 <ArrowRight size={13} />
              </a>
            </div>
            <div className="gr-rate">
              <button type="button" className="btn btn-ghost" onClick={() => rate(1)}>
                1 遗忘（明天）
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => rate(2)}>
                2 勉强（+1 天）
              </button>
              <button type="button" className="btn btn-sage" onClick={() => rate(3)}>
                3 记得（+{good} 天）
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => rate(4)}>
                4 轻松（+{easy} 天）
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
