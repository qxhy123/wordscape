// 本课词汇（原 assets/lesson-vocab.js）：英语来自言洲词库（课文官方词表 + 正文命中的实义词），与词卡、学习进度互通。
// 日语课改用 JpLessonVocab。
import { useMemo, useState } from "react";
import { useAtlas } from "../../atlas/context";
import type { WordRef } from "../../atlas/types";
import { sentenceText } from "../../course/data";
import { play } from "../../lib/audio";
import { href } from "../../lib/router";
import { isMastered } from "../../store/srs";
import { useStore } from "../../store/store";
import { useReadExtras } from "./context";
import { JpLessonVocab } from "./JpLessonVocab";
import { VocabPanel, type VocabChip, type VocabTab } from "./VocabPanel";

// 面板只展示实义词；功能词仍保留在词卡的课文关联里。
const STOP = new Set(
  (
    "a an the and or but if so as than then that this these those there here when where while who whom whose which what why how not no nor yes to of in " +
    "on at by for with about into onto from up down out off over under again also too very just only more most much many some any all both each every other another " +
    "it its he him his she her they them their we us our you your i me my mine be am is are was were been being do does did done have has had having will " +
    "would shall should can could may might must one two three first last own same such because before after between through during without within upon per via"
  ).split(" "),
);
const ACCENT_KEY = "nce-lesson-vocab-accent";
const PAGE_LIMIT = 60;

/** 本课词汇面板：英语 / 日语自动切换。 */
export function LessonVocab() {
  const { book } = useReadExtras();
  return book.lang === "ja" ? <JpLessonVocab /> : <EnLessonVocab />;
}

function lookup(byWord: Map<string, WordRef>, raw: string): WordRef | undefined {
  const w = raw.toLowerCase().replace(/’/g, "'").replace(/'s$/, "");
  const tries = [w, w.replace(/s$/, ""), w.replace(/es$/, ""), w.replace(/ies$/, "y"), w.replace(/ed$/, ""), w.replace(/d$/, ""), w.replace(/ing$/, ""), w.replace(/ing$/, "e")];
  for (const t of tries) {
    const hit = byWord.get(t);
    if (hit) return hit;
  }
}

function EnLessonVocab() {
  const atlas = useAtlas();
  const { book, lesson } = useReadExtras();
  const progress = useStore((s) => s.progress);
  const [accent, setAccent] = useState<"us" | "uk">(() => (localStorage.getItem(ACCENT_KEY) === "uk" ? "uk" : "us"));
  const [playing, setPlaying] = useState<string | null>(null);
  const unit = useMemo(() => (atlas.unitsByBook.get(book.id) ?? []).find((u) => u.lessonId === lesson.id), [atlas, book.id, lesson.id]);

  const words = useMemo(() => {
    const core = new Set(unit?.vocab ?? []);
    const seen = new Map<string, WordRef>();
    for (const id of core) {
      const ref = atlas.byId.get(id);
      if (ref) seen.set(id, ref);
    }
    const text = lesson.paragraphs.flatMap((p) => p.sentences.map(sentenceText)).join(" ");
    for (const tok of text.match(/[A-Za-z]+(?:[’'-][A-Za-z]+)*/g) ?? []) {
      if (STOP.has(tok.toLowerCase())) continue;
      const ref = lookup(atlas.byWord, tok);
      if (ref && !STOP.has(ref.word.toLowerCase())) seen.set(ref.id, ref);
    }
    const rank = (r: WordRef) => (r.cefr >= 4 ? r.cefr - 3 : 0);
    return [...seen.values()]
      .map((r, order) => ({ r, order, core: core.has(r.id) }))
      .sort((a, b) => rank(b.r) - rank(a.r) || Number(b.core) - Number(a.core) || a.order - b.order);
  }, [atlas, unit, lesson]);

  if (!words.length)
    return (
      <section className="rd-vocab rd-vocab-empty">
        <strong>本课词汇 · 词光</strong>
        <p className="rd-muted">这一课暂时没有匹配到词库收录的单词。</p>
        <a className="chip-btn" href={href({ page: "atlas" })}>
          打开词汇图鉴
        </a>
      </section>
    );

  const chips: (VocabChip & { b1: boolean })[] = words.map(({ r, core }) => {
    const card = progress.cards[r.id];
    const level = atlas.cefr[r.cefr] ?? "";
    return {
      id: r.id,
      word: r.word,
      lang: "en",
      zh: r.zh,
      level,
      levelTone: r.cefr >= 4 ? level : "A2",
      core,
      status: !card ? "new" : isMastered(card) ? "mastered" : "learning",
      starred: progress.bookmarks.includes(r.id),
      href: href({ page: "word", id: r.id }),
      canPlay: true,
      b1: r.cefr >= 6,
    };
  });
  const core = chips.filter((c) => c.core);
  const b1 = chips.filter((c) => c.b1);
  const focus = chips.filter((c) => c.core || c.b1);
  const mastered = chips.filter((c) => c.status === "mastered").length;
  const learning = chips.filter((c) => c.status === "learning").length;
  const unlearned = chips.filter((c) => c.status === "new");
  const tabs: VocabTab[] = [];
  if (focus.length && focus.length < chips.length) tabs.push({ id: "focus", label: `精讲与进阶 ${focus.length}`, words: focus });
  if (core.length && core.length < chips.length && core.length !== focus.length) tabs.push({ id: "core", label: `本课精讲 ${core.length}`, words: core });
  if (b1.length && b1.length < chips.length) tabs.push({ id: "b1", label: `B1+ ${b1.length}`, words: b1 });
  if ((mastered || learning) && unlearned.length) tabs.push({ id: "unlearned", label: `仅看未学 ${unlearned.length}`, words: unlearned });
  tabs.push({ id: "all", label: `全部实义词 ${chips.length}`, words: chips });
  const accentLabel = accent === "us" ? "美音" : "英音";

  const onPlay = async (c: VocabChip) => {
    const ref = atlas.byId.get(c.id);
    if (!ref) return;
    setPlaying(c.id);
    await play(atlas.audio(ref, accent), ref.word, accent);
    setPlaying((p) => (p === c.id ? null : p));
  };
  return (
    <VocabPanel
      title="本课词汇 · 词光"
      summary={`${chips.length} 实义词${core.length ? ` / 精讲 ${core.length}` : ""}${mastered || learning ? ` · 词光已掌握 ${mastered} 词${learning ? ` / 学习中 ${learning} 词` : ""}` : ""}`}
      head={
        <div className="rd-vocab-head">
          <p className="rd-muted">按 CEFR 难度降序排列；点词进入完整词卡。</p>
          <button
            type="button"
            className="chip-btn"
            aria-label="切换单词发音口音"
            onClick={() => {
              const next = accent === "us" ? "uk" : "us";
              setAccent(next);
              localStorage.setItem(ACCENT_KEY, next);
            }}
          >
            发音：{accentLabel}
          </button>
        </div>
      }
      tabs={tabs}
      initialTab={focus.length >= 6 && focus.length < chips.length ? "focus" : "all"}
      limit={PAGE_LIMIT}
      onPlay={onPlay}
      playing={playing}
      actions={
        <>
          {unit && (
            <a className="btn btn-terra rd-vocab-cta" href={href({ page: "lesson", id: unit.id, tab: "vocab" })}>
              去词光刷本课词 →
            </a>
          )}
          <a className="chip-btn" href={href({ page: "practice" })}>
            打字练习
          </a>
          <a className="chip-btn" href={href({ page: "atlas" })}>
            完整词汇图鉴
          </a>
          <a className="chip-btn" href={href({ page: "today" })}>
            今日复习
          </a>
        </>
      }
    />
  );
}
