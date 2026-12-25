import { ArrowLeft, Star } from "lucide-react";
import { useEffect, useMemo } from "react";
import { toast } from "../ui/Toast";
import { LevelBadge, SpeakBtn, Thumb } from "./Bits";
import { jvHref, levelOfId, loadExamples, loadKanji, wordHref } from "./data";
import { speakWord, stopSpeech } from "./audio";
import { useAllWords, useAsync, useWordPool } from "./hooks";
import { JSynSection, useJSynGroups } from "./JSynCards";
import { startWordSession } from "./session";
import { toggleSaved, useVocabState } from "./store";
import type { ImageIndex, Level, VocabWord } from "./types";
import { ExamplesSection, KanjiSection, kanjiChars, ProgressPanel, readingUnits, RelatedSection } from "./WordSections";

export function WordView({ id, images }: { id: string; images: ImageIndex | null }) {
  const state = useVocabState();
  const level = levelOfId(id);
  const pool = useWordPool(level ? [level as Level] : []);
  const word = pool.byId.get(id);
  // 同音词、相关词条与前后翻页需要全部级别：先渲染本词，再在后台补齐。
  const all = useAllWords(Boolean(word));
  const examples = useAsync(() => loadExamples(), []);
  const kanji = useAsync(() => loadKanji(), []);
  const synGroups = useJSynGroups(id);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [id]);

  useEffect(() => {
    if (!word || !state.settings.autoSpeak) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const timer = window.setTimeout(() => void speakWord(word.id, word.reading), 260);
    return () => {
      window.clearTimeout(timer);
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word?.id]);

  const order = useMemo(() => {
    const index = all.words.findIndex((item) => item.id === id);
    return { index, prev: index > 0 ? all.words[index - 1] : undefined, next: index >= 0 ? all.words[index + 1] : undefined };
  }, [all.words, id]);

  if (pool.loading) return <div className="jv-loading">正在载入词条…</div>;
  if (!word) {
    return (
      <section className="jv-head">
        <h1 className="jv-title">词条不存在</h1>
        <p className="lede">这个链接可能来自旧数据。回到图鉴重新选择。</p>
        <a className="btn btn-ghost" href={jvHref(["atlas"])}>
          返回图鉴
        </a>
      </section>
    );
  }

  const card = state.cards[word.id];
  const sameAll = all.words.filter((item) => item.reading === word.reading && item.id !== word.id);
  const same = sameAll.slice(0, 8);
  const units = readingUnits(word.reading);
  const characters = kanjiChars(word.word);
  const books = word.books || [];
  const wordExamples = examples.data?.[word.id] || [];

  const practice = () => {
    startWordSession(word).catch(() => toast("词库载入失败", "warn"));
  };

  return (
    <div className="jv-word">
      <a className="jv-back" href={jvHref(["atlas"])}>
        <ArrowLeft size={15} /> 返回词汇图鉴
      </a>
      <div className="jv-word-page">
        <article className={`jv-word-card ${state.settings.artStyle === "classic" ? "is-classic" : ""}`}>
          <div className="jv-specimen">
            № {order.index < 0 ? "—" : String(order.index + 1).padStart(4, "0")} <i /> 標準日本語 · 語彙
          </div>
          <div className="jv-word-hero">
            <div className="jv-word-copy">
              <div className="jv-kicker">
                <LevelBadge level={word.level} />
                {books.map((book) => (
                  <span key={book} className="chip">
                    {book}
                  </span>
                ))}
                <span className="chip">{word.pos}</span>
              </div>
              <h1 className="jv-word-big" lang="ja">
                {word.word}
              </h1>
              <p className="jv-word-reading" lang="ja">
                {word.reading}
              </p>
              <p className="jv-word-romaji">{word.romaji}</p>
              <div className="jv-actions">
                <SpeakBtn
                  className="btn btn-primary"
                  label="朗读这个词"
                  iconSize={17}
                  onPlay={() => speakWord(word.id, word.reading)}
                />
                <button
                  className={`btn ${card?.saved ? "btn-terra" : "btn-ghost"}`}
                  type="button"
                  onClick={() => toast(toggleSaved(word.id) ? "已加入收藏。" : "已取消收藏。", "ok")}
                >
                  <Star size={16} fill={card?.saved ? "currentColor" : "none"} /> {card?.saved ? "已收藏" : "收藏"}
                </button>
              </div>
            </div>
            {images?.[word.id] && (
              <figure className="jv-word-figure">
                <Thumb wordId={word.id} images={images} size="img" alt={`${word.word} 插画`} />
              </figure>
            )}
          </div>

          <section className="jv-word-section">
            <div className="jv-section-head">
              <h2 className="jv-h2">释义</h2>
              <span className="muted">{word.meanings.length} 条</span>
            </div>
            <ol className="jv-meanings">
              {word.meanings.map((meaning, index) => (
                <li key={index}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {meaning}
                </li>
              ))}
            </ol>
          </section>

          <ExamplesSection examples={wordExamples} loading={examples.loading} />

          <JSynSection entryId={word.id} groups={synGroups} />

          <section className="jv-word-section">
            <div className="jv-section-head">
              <h2 className="jv-h2">读音拆解</h2>
              <span className="muted">{units.length} 拍</span>
            </div>
            <div className="jv-mora-row">
              {units.map((unit, index) => (
                <span key={index} className="jv-mora">
                  <b lang="ja">{unit}</b>
                  <small>{String(index + 1).padStart(2, "0")}</small>
                </span>
              ))}
            </div>
            <p className="jv-note">
              假名 {word.reading} · 罗马字 {word.romaji || "—"}
              {characters.length ? ` · 汉字 ${characters.length} 个` : ""}
            </p>
          </section>

          <KanjiSection word={word} kanji={kanji.data} />
          <RelatedSection word={word} all={all.words} />
        </article>

        <aside className="jv-word-aside">
          <ProgressPanel card={card} onPractice={practice} />
          <section className="panel jv-aside-panel">
            <div className="panel-head">
              <h2 className="jv-h3">同音词</h2>
              <span className="muted">{all.loading ? "…" : sameAll.length}</span>
            </div>
            {same.length ? (
              <div className="jv-same">
                {same.map((item: VocabWord) => (
                  <a key={item.id} href={wordHref(item.id)}>
                    <b lang="ja">{item.word}</b>
                    <span>{item.meanings[0]}</span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="muted">{all.loading ? "正在比对词库…" : "词库里没有其他同音词。"}</p>
            )}
            {sameAll.length > same.length && (
              <p className="muted">
                只显示前 {same.length} 个，共 {sameAll.length} 个。
              </p>
            )}
          </section>
          <section className="panel jv-aside-panel">
            <div className="panel-head">
              <h2 className="jv-h3">教材出处</h2>
              <span className="muted">{books.length || "—"}</span>
            </div>
            {books.length ? (
              <>
                <div className="chips">
                  {books.map((book) => (
                    <span key={book} className="chip">
                      {book}
                    </span>
                  ))}
                </div>
                <p className="muted jv-mt">词条出现在这套教材的词汇表中；出处按教材整理。</p>
              </>
            ) : (
              <p className="muted">这本词库没有收录该词在教材中的出处。</p>
            )}
          </section>
          {word.forms?.length ? (
            <section className="panel jv-aside-panel">
              <div className="panel-head">
                <h2 className="jv-h3">其他写法</h2>
                <span className="muted">{word.forms.length}</span>
              </div>
              <div className="chips">
                {word.forms.map((form) => (
                  <span key={form} className="chip" lang="ja">
                    {form}
                  </span>
                ))}
              </div>
            </section>
          ) : null}
        </aside>
      </div>

      <nav className="jv-pager" aria-label="词条翻页">
        {order.prev ? (
          <a href={wordHref(order.prev.id)}>
            <small>← 上一个</small>
            <b lang="ja">{order.prev.word}</b>
            <span lang="ja">{order.prev.reading}</span>
          </a>
        ) : (
          <span className="jv-pager-empty">{all.loading ? "" : "已经是第一个词"}</span>
        )}
        {order.next ? (
          <a href={wordHref(order.next.id)} className="is-next">
            <small>下一个 →</small>
            <b lang="ja">{order.next.word}</b>
            <span lang="ja">{order.next.reading}</span>
          </a>
        ) : (
          <span className="jv-pager-empty is-next">{all.loading ? "" : "已经是最后一个词"}</span>
        )}
      </nav>
    </div>
  );
}
