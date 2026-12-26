// 单句拆解卡片（原 sentenceView）：原句、句意、上下文、主干与推导、关键点、标签与折叠分区。
import { Star } from "lucide-react";
import { memo, useEffect, useMemo, useState } from "react";
import type { RawLesson } from "../course/data";
import { isBookmarked, toggleBookmark, useReaderState } from "../course/readerState";
import { href } from "../lib/router";
import { cue } from "../lib/sound";
import { toast } from "../ui/Toast";
import { GrammarReasoning, JpForms, LayersAndForms, normDupText, Notes, Roles, TagLinks, type HlBind } from "./Analysis";
import { useReader } from "./context";
import { PronunciationTip, SentenceLoopButton, SentencePeekButton, SentencePlayButton, StudyLab, useBlindListening } from "./extras";
import { RelatedFold, UsageFold, WordingFold } from "./Folds";
import { LineSensesContext, lineSenses, useBookSenseTags } from "../ui/lineSenses";
import { SentenceText } from "./SentenceText";
import type { ReaderSentence } from "./types";

export interface DeepLink {
  view?: "grammar" | "wording" | "usage";
  note?: number;
}

interface Props {
  sentence: ReaderSentence;
  active: boolean;
  deep: DeepLink | null;
}

function SentenceCardImpl({ sentence, active, deep }: Props) {
  const ctx = useReader();
  const { lang, book, index, lesson, bookId } = ctx;
  const senseTags = useBookSenseTags(bookId);
  const rs = useReaderState();
  const saved = isBookmarked(rs, book, sentence.id);
  const { blind, isPeeked, togglePeek } = useBlindListening();
  const peek = isPeeked(sentence.id);

  const [hover, setHover] = useState<string | null>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const bind: HlBind = useMemo(
    () => ({ hover: setHover, lock: (p) => setLocked((cur) => (cur === p ? null : p)), locked }),
    [locked],
  );
  const [wordingOpen, setWordingOpen] = useState(deep?.view === "wording");
  const [usageOpen, setUsageOpen] = useState(deep?.view === "usage" || Boolean(deep?.note));

  useEffect(() => {
    if (!deep) return;
    if (deep.view === "wording") setWordingOpen(true);
    if (deep.view === "usage" || deep.note) setUsageOpen(true);
    const target = deep.note
      ? `${sentence.id}-usage-note-${deep.note}`
      : deep.view
        ? `${sentence.id}-${deep.view}`
        : "";
    if (!target) return;
    const t = window.setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    return () => window.clearTimeout(t);
  }, [deep, sentence.id]);

  const grammarNorms = useMemo(
    () => (sentence.deepDive?.grammar || []).map((p) => normDupText(p.explanation)).filter(Boolean),
    [sentence],
  );
  const isDup = (text: string) => {
    const n = normDupText(text);
    return n.length >= 12 && grammarNorms.some((g) => g === n || g.includes(n));
  };
  const notes = lang === "ja"
    ? sentence.notes || []
    : (sentence.notes || []).filter((n) => n.title.includes("原书疑似") || !isDup(n.explanation));

  const text = lang === "ja" ? sentence.japanese || "" : sentence.english || "";
  const onBookmark = () => {
    const audio = lang === "ja"
      ? { path: index.audio.natural[sentence.id]?.path }
      : { audioId: index.audio.natural[sentence.id]?.audioId || index.audio.classic[sentence.id]?.audioId };
    const now = toggleBookmark(book, lesson as unknown as RawLesson, sentence, audio);
    void cue(now ? "twinkle" : "tap");
    toast(now ? `已收藏 ${sentence.id}，加入难句复习` : `已取消收藏 ${sentence.id}`, now ? "ok" : "info");
  };
  const peekToggle = (e: React.MouseEvent) => {
    if (!blind || (e.target as HTMLElement).closest("a, button")) return;
    togglePeek(sentence.id);
  };

  return (
    <article
      className={`sentence rd-card${active ? " is-active" : ""}${peek ? " rd-peek" : ""}`}
      id={sentence.id}
      data-sentence-id={sentence.id}
    >
      <div className="rd-card-tools">
        <SentencePeekButton sentenceId={sentence.id} />
        <button
          type="button"
          className={`rd-bookmark${saved ? " is-saved" : ""}`}
          aria-pressed={saved}
          aria-label={saved ? "取消收藏本句" : "收藏本句"}
          onClick={onBookmark}
        >
          <Star size={13} fill={saved ? "currentColor" : "none"} /> {saved ? "已收藏" : "收藏"}
        </button>
        <a className="rd-sid" href={href({ page: "read", book: ctx.bookId, lesson: lesson.id, s: sentence.id })}>
          {sentence.id}
        </a>
      </div>
      {sentence.speaker && <p className="rd-speaker" lang={lang}>{sentence.speaker}</p>}
      <div className="rd-line">
        <p className={lang === "ja" ? "japanese rd-text" : "english rd-text"} lang={lang} onClick={peekToggle}>
          <LineSensesContext.Provider value={lineSenses(senseTags, sentence.id)}>
            <SentenceText
              text={text}
              sentence={sentence}
              lang={lang}
              syntaxOn={ctx.syntaxOn}
              irregOn={ctx.irregOn}
              focus={ctx.focus}
              hlPhrase={hover ?? locked}
              lookup={ctx.lookup}
              jpVocab={ctx.jpVocab}
              jpRole={ctx.jpRoles?.[sentence.id]}
            />
          </LineSensesContext.Provider>
        </p>
        <div className="rd-line-actions">
          <SentencePlayButton sentence={sentence} />
          <SentenceLoopButton sentence={sentence} />
        </div>
      </div>
      <p className="meaning rd-meaning" onClick={peekToggle}>
        <strong>句意：</strong>
        {sentence.meaning}
      </p>
      {lang === "en" && <PronunciationTip sentence={sentence} />}
      <StudyLab sentence={sentence} />
      <div className="rd-analysis">
        {sentence.contextNote && (
          <aside className="rd-context">
            <h3>放回上下文理解</h3>
            <p>{sentence.contextNote}</p>
          </aside>
        )}
        <h3 className="rd-atitle">{lang === "ja" ? "① 句子怎样组成" : "① 主干与句法推导"}</h3>
        {lang === "en" && sentence.main?.length ? <Roles main={sentence.main} sentence={text} /> : null}
        <GrammarReasoning sentence={sentence} bind={bind} />
        {lang === "ja" && <JpForms forms={sentence.forms || []} bind={bind} />}
        <Notes notes={notes} heading={lang === "ja" ? "③ 本句关键点" : "④ 本句关键点"} />
        <TagLinks tags={sentence.grammarTags || []} />
        <div className="rd-folds">
          {lang === "en" && <LayersAndForms sentence={sentence} bind={bind} isDup={isDup} />}
          <WordingFold sentence={sentence} bind={bind} open={wordingOpen} onToggle={setWordingOpen} />
          <UsageFold sentence={sentence} bind={bind} open={usageOpen} onToggle={setUsageOpen} />
          <RelatedFold sentence={sentence} />
        </div>
      </div>
    </article>
  );
}

export const SentenceCard = memo(SentenceCardImpl);
