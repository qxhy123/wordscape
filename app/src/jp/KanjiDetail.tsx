/* 课文汉字：单字讲解（音训读法、例词、原课文句子）。 */
import { useState } from "react";
import {
  alternateReadings,
  charWords,
  hasAudio,
  isReadingReference,
  kindLabel,
  originLabel,
  readingKey,
  readingReference,
  sourceFor,
  usableWord,
  wordMeaning,
  type KanjiIndex,
} from "./kanjiModel";
import { JP_BOOK_SHORT, jpReadHref, safeExternal } from "./shared";
import type { JpAudioController } from "./useJpAudio";
import type { KanjiCharacter, KanjiPlayableWord, KanjiWord } from "./types";

export const readingPlayKey = (kind: string, raw: string) => `reading:${kind}:${raw}`;

export interface KanjiAudioSettings {
  speed: string;
  repeats: string;
}

function ReadingGroup({
  index,
  title,
  readings,
  kind,
  character,
  activeKey,
  onPlay,
}: {
  index: KanjiIndex;
  title: string;
  readings: string[] | undefined;
  kind: string;
  character: string;
  activeKey: string | null;
  onPlay: (word: KanjiPlayableWord) => void;
}) {
  return (
    <div className="jpt-reading-group">
      <h4>{title}</h4>
      <div className="jpt-reading-values">
        {readings?.length ? (
          readings.map((raw) => {
            const key = readingKey(raw);
            const reference = readingReference(index, key, kind, raw, character);
            const clip = index.readingAudio[key];
            const notes: string[] = [];
            if (clip?.mode === "linking" && clip.note) notes.push(clip.note);
            if (raw.includes("-")) notes.push("接头／接尾片段，需与其他部分结合，不能单独当词。");
            const label = `${character}的${title}：${raw}；播放 ${reference?.audioReading || clip?.audioReading || key}${
              kind === "nanori" ? "。字典收录的人名读法，不确认具体人物姓名。" : ""
            }${notes.length ? `。${notes.join(" ")}` : ""}`;
            return (
              <span key={raw} className="jpt-reading-option">
                <button
                  type="button"
                  className={`jpt-reading-btn${activeKey === readingPlayKey(kind, raw) ? " is-playing" : ""}`}
                  aria-label={reference ? label : `${label}。音频尚未加载。`}
                  disabled={!reference}
                  onClick={() => reference && onPlay(reference)}
                >
                  <span aria-hidden="true">{reference ? "🔊" : "—"}</span>
                  <span lang="ja">{raw}</span>
                </button>
                {notes.length > 0 && <span className="jpt-hint">{notes.join(" ")}</span>}
              </span>
            );
          })
        ) : (
          <span className="jpt-muted">未列出</span>
        )}
      </div>
      {kind === "nanori" && readings?.length ? <p className="jpt-hint">字典人名参考，具体姓名须另核读法。</p> : null}
    </div>
  );
}

export function AlternateReadingNote({ word }: { word: KanjiWord }) {
  const other = alternateReadings(word);
  if (!other.length) return null;
  return (
    <p className="jpt-hint">
      同义读法也可用：<span lang="ja">{other.join("・")}</span>。音频示范上方的读法。
    </p>
  );
}

function WordCard({
  index,
  word,
  activeKey,
  onPlay,
}: {
  index: KanjiIndex;
  word: KanjiWord;
  activeKey: string | null;
  onPlay: (word: KanjiPlayableWord) => void;
}) {
  const source = sourceFor(index, word);
  const contexts = (word.courses || []).filter((c) => jpReadHref(c.bookId, c.lessonId, c.sentenceId) && c.sentenceId).slice(0, 3);
  const external = safeExternal(word.sourceUrl);
  const playLabel = isReadingReference(word) ? "听字典音读" : "听整词";
  const dictionary = word.origin === "dictionary";
  return (
    <article className="jpt-kanji-word">
      <span className={`jpt-badge${dictionary ? " is-dictionary" : ""}`}>{originLabel(word)}</span>
      <h4 lang="ja">{word.expression}</h4>
      <p className="jpt-kanji-word-reading" lang="ja">
        {word.reading}
      </p>
      <AlternateReadingNote word={word} />
      <p>{wordMeaning(word)}</p>
      {word.note && <p className="jpt-hint">用法提示：{word.note}</p>}
      {contexts.length > 0 && (
        <p className="jpt-kanji-contexts">
          {contexts.map((c) => (
            <a key={`${c.bookId}-${c.sentenceId}`} className="jpt-link" href={jpReadHref(c.bookId, c.lessonId, c.sentenceId)}>
              {(JP_BOOK_SHORT[c.bookId] || c.bookId) + " " + c.lessonId + " · 原句"}
            </a>
          ))}
        </p>
      )}
      {hasAudio(index, word) && source && (
        <>
          <button
            type="button"
            className={`btn btn-ghost btn-sm${activeKey === word.id ? " is-playing" : ""}`}
            aria-label={`${playLabel}：${word.expression}`}
            onClick={() => onPlay(word)}
          >
            ▶ {playLabel}
          </button>
          <p className="jpt-credit">
            读音来源：{source.label || source.type || "随页音频"}
            {safeExternal(source.url) && (
              <>
                {" · "}
                <a className="jpt-link" href={source.url} target="_blank" rel="noopener noreferrer">
                  来源
                </a>
              </>
            )}
          </p>
        </>
      )}
      {dictionary && external && (
        <p className="jpt-credit">
          <a className="jpt-link" href={external} target="_blank" rel="noopener noreferrer">
            字典出处
          </a>
        </p>
      )}
    </article>
  );
}

function highlight(text: string, character: string) {
  const parts = String(text || "").split(character);
  return parts.flatMap((part, i) => (i === 0 ? [part] : [<mark key={i}>{character}</mark>, part]));
}

export function KanjiDetail({
  index,
  character,
  player,
  settings,
  onSettings,
  onPlay,
  onPractice,
  onBackToList,
}: {
  index: KanjiIndex;
  character: KanjiCharacter;
  player: JpAudioController;
  settings: KanjiAudioSettings;
  onSettings: (patch: Partial<KanjiAudioSettings>) => void;
  onPlay: (word: KanjiPlayableWord) => void;
  onPractice: (character: string) => void;
  onBackToList: () => void;
}) {
  const [shown, setShown] = useState({ character: character.character, count: 6 });
  const count = shown.character === character.character ? shown.count : 6;
  const list = charWords(index, character);
  const examples = character.examples || [];
  const allReference = list.length > 0 && list.every(isReadingReference);
  const special =
    character.kind === "chinese-quote"
      ? "这是课文引用的中文简体字，按原文保留；本页不为它设置单字日语读音题。"
      : character.kind === "iteration"
        ? "「々」重复前一个汉字，实际读音随整个词变化。请结合完整例词学习。"
        : "";

  return (
    <article id="kanji-detail" className="jpt-kanji-detail" aria-label="当前汉字讲解" tabIndex={-1}>
      <div className="jpt-kanji-detail-head">
        <div className="jpt-kanji-big" lang="ja">
          {character.character}
        </div>
        <div className="jpt-kanji-detail-copy">
          <span className="jpt-badge is-special">{kindLabel(character)}</span>
          <h3>
            {character.character} · 原文 {Number(character.frequency) || 0} 次
          </h3>
          {character.meaningsEn?.length ? <p>字义参考（英）：{character.meaningsEn.join("；")}</p> : null}
          {special && <p>{special}</p>}
          {character.note && <p>{character.note}</p>}
        </div>
      </div>
      <div className="jpt-audio-bar">
        <label className="jpt-field">
          <span>播放速度</span>
          <select className="jpt-select" value={settings.speed} onChange={(e) => onSettings({ speed: e.target.value })}>
            <option value="1">正常</option>
            <option value="0.8">慢一点 · 0.8×</option>
          </select>
        </label>
        <label className="jpt-field">
          <span>播放方式</span>
          <select className="jpt-select" value={settings.repeats} onChange={(e) => onSettings({ repeats: e.target.value })}>
            <option value="3">跟读 · 三遍</option>
            <option value="1">单遍</option>
          </select>
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => player.stop("播放已停止。")}>
          停止播放
        </button>
      </div>
      <p className={`jpt-status is-${player.status.tone}`} role="status" aria-live="polite">
        {player.status.text}
      </p>
      {character.kind === "kanji" && (
        <>
          <div className="jpt-reading-columns">
            {(["on", "kun", "nanori"] as const).map((kind) => (
              <ReadingGroup
                key={kind}
                index={index}
                title={{ on: "音读", kun: "训读", nanori: "名乘" }[kind]}
                readings={character[kind]}
                kind={kind}
                character={character.character}
                activeKey={player.activeKey}
                onPlay={onPlay}
              />
            ))}
          </div>
          <p className="jpt-hint">
            点击每条读法可听读法参考音，沿用上方倍速与播放次数。训读中的「.」标出送り仮名位置，「-」标接头或接尾位置；播放时略去这两个记号，长音「ー」保留。名乘为字典人名参考，不确认具体姓名。播放状态会标出音频类型与来源。
          </p>
        </>
      )}
      <div className="jpt-actions">
        {character.kind !== "chinese-quote" && list.some((word) => usableWord(index, word)) && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onPractice(character.character)}>
            练这个字的词语 →
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToList}>
          回到字表 ↑
        </button>
      </div>
      <h3 className="jpt-subhead">{allReference ? "字典字音参照" : "把字放进词语里"}</h3>
      {allReference && <p className="jpt-hint">这些是字典收录的字音，不能据此确认原文人物姓名的读法。</p>}
      {list.length ? (
        <>
          <div className="jpt-kanji-words">
            {list.slice(0, count).map((word) => (
              <WordCard key={word.id} index={index} word={word} activeKey={player.activeKey} onPlay={onPlay} />
            ))}
          </div>
          {list.length > count && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                player.stop();
                setShown({ character: character.character, count: count + 6 });
              }}
            >
              再看 {Math.min(6, list.length - count)} 个词 · 还有 {list.length - count} 个
            </button>
          )}
        </>
      ) : (
        <p className="jpt-muted">当前没有可用的独立日语例词读音，请结合下方原句理解。</p>
      )}
      <h3 className="jpt-subhead">回到原课文</h3>
      <div className="jpt-kanji-examples">
        {examples.map((example) => {
          const link = jpReadHref(example.bookId, example.lessonId, example.sentenceId);
          const pages = example.pdfPages?.length
            ? `${example.pdfPageScope === "lesson" ? "该课 PDF 页" : "段落 PDF 页"} ${example.pdfPages.join("、")}`
            : "";
          return (
            <article key={`${example.bookId}-${example.sentenceId}`} className="jpt-kanji-example">
              <p className="jpt-kanji-example-ja" lang="ja">
                {highlight(example.japanese, character.character)}
              </p>
              {example.chinese && <p>{example.chinese}</p>}
              <p className="jpt-credit">
                {link && (
                  <a className="jpt-link" href={link}>
                    {`${JP_BOOK_SHORT[example.bookId] || index.bookTitles.get(example.bookId) || example.bookId} · ${example.lessonId} ${example.lessonTitle} · ${example.sentenceId}`}{" "}
                    →
                  </a>
                )}
                {pages && (
                  <>
                    <br />
                    {pages}
                  </>
                )}
              </p>
            </article>
          );
        })}
      </div>
    </article>
  );
}
