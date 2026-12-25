/* 课文汉字：读音、词语与练习（移植自原站点 japanese/kanji/）。 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadPrivate, loadPublic } from "../../course/data";
import { go, href, type Route } from "../../lib/router";
import { JpToolNav, scrollToSection } from "../../jp/JpToolNav";
import { KanjiCatalog } from "../../jp/KanjiCatalog";
import { KanjiDetail, readingPlayKey, type KanjiAudioSettings } from "../../jp/KanjiDetail";
import { KanjiPractice, type KanjiPlayOptions } from "../../jp/KanjiPractice";
import { KanjiProgressPanel } from "../../jp/KanjiProgressPanel";
import {
  buildKanjiIndex,
  hasAudio,
  isCharacterReading,
  kanjiAudioUrl,
  readingPlaybackLabel,
  readingSourceLabel,
  sourceFor,
  type KanjiIndex,
} from "../../jp/kanjiModel";
import {
  loadKanjiProgress,
  persistKanjiProgress,
  recordKanjiAnswer,
  recordKanjiSelf,
  type KanjiProgress,
} from "../../jp/kanjiProgress";
import type { KanjiPracticeConfig } from "../../jp/kanjiSession";
import { useLoaded } from "../../jp/shared";
import type { KanjiAudioMap, KanjiData, KanjiPlayableWord, KanjiReadingMap } from "../../jp/types";
import { useJpAudio } from "../../jp/useJpAudio";
import { toast } from "../../ui/Toast";
import "../../styles/jp-tools.css";

const loadKanji = () =>
  Promise.all([
    loadPrivate<KanjiData>("kanji"),
    loadPublic<KanjiAudioMap>("kanji-audio"),
    loadPublic<KanjiReadingMap>("kanji-reading-audio"),
  ]).then(([data, audio, reading]) => buildKanjiIndex(data, audio, reading));

const SECTIONS = [
  { id: "characters", label: "汉字索引" },
  { id: "reading-guide", label: "读音要点" },
  { id: "practice", label: "记忆练习" },
];

export function KanjiPage({ route }: { route: Extract<Route, { page: "tool" }> }) {
  const { data: index, error } = useLoaded(loadKanji, "汉字数据未能加载。请稍后重试。");
  if (error) return <div className="page jpt-page"><p className="jpt-empty">{error}</p></div>;
  if (!index) {
    return (
      <div className="boot" aria-busy="true">
        <span className="spinner" />
      </div>
    );
  }
  return <KanjiTool index={index} routeChar={route.rest[0] === "char" ? route.rest[1] : undefined} />;
}

function KanjiTool({ index, routeChar }: { index: KanjiIndex; routeChar?: string }) {
  const [{ progress, storageOK }, setStore] = useState(() => loadKanjiProgress((id) => index.byWord.has(id)));
  const [settings, setSettings] = useState<KanjiAudioSettings>({ speed: "1", repeats: "3" });
  const [config, setConfig] = useState<KanjiPracticeConfig>({
    mode: "flash",
    book: "all",
    lesson: "all",
    shapeSet: "all",
    reviewOnly: false,
    character: null,
  });
  const [restartNonce, setRestartNonce] = useState(0);
  const fallback = useMemo(
    () => index.data.characters.find((c) => c.kind === "kanji")?.character || index.data.characters[0]?.character || null,
    [index],
  );
  const routeValid = routeChar !== undefined && index.byCharacter.has(routeChar);
  const selected = routeValid ? (routeChar as string) : fallback;
  const character = selected ? index.byCharacter.get(selected) : undefined;
  const notice = routeChar !== undefined && !routeValid ? "该字不在六册原文字表中；可用搜索继续查找。" : "";
  const player = useJpAudio("点击按钮听读音；例词播放完整词语，字音参照另行标明。");

  useEffect(() => {
    player.stop();
    if (routeValid) window.setTimeout(() => scrollToSection("kanji-detail", true), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeChar]);

  const commit = useCallback((update: (current: KanjiProgress) => KanjiProgress) => {
    setStore((current) => {
      const next = update(current.progress);
      return { progress: next, storageOK: persistKanjiProgress(next) };
    });
  }, []);

  const playWord = (word: KanjiPlayableWord, options: KanjiPlayOptions = {}) => {
    if (!hasAudio(index, word)) return;
    const reading = isCharacterReading(word);
    const label = reading ? readingPlaybackLabel(word) : word.expression;
    const source = reading ? ` · ${readingSourceLabel(sourceFor(index, word))}` : "";
    void player.play(
      [{ url: kanjiAudioUrl(word), label, key: reading ? readingPlayKey(word.kind, word.rawReading) : word.id }],
      {
        speed: Number(settings.speed),
        repeats: Number(settings.repeats),
        gap: 1200,
        playingText: (_clip, i, n) =>
          `${options.concealed ? "正在播放题目中的完整词语" : `正在播放：${label}`} · 第 ${i}/${n} 遍${source}`,
        gapText: reading ? "停一小会儿，跟读刚才的字典读法……" : "停一小会儿，跟读刚才的完整词语……",
        endedText: () => (reading ? `播放完毕：${label}${source}` : "播放完毕，可以再听一次并跟读。"),
        errorText: "读音未能播放。请重试，并确认资源源中的汉字 audio 文件夹完整。",
        onStarted: options.onStarted,
      },
    );
  };

  const select = (c: string) => go({ page: "tool", tool: "kanji", rest: ["char", c], params: {} });

  const practiceCharacter = (c: string) => {
    setConfig((current) => ({ ...current, book: "all", lesson: "all", reviewOnly: false, character: c }));
    setRestartNonce((n) => n + 1);
    scrollToSection("kanji-practice-heading", true);
  };

  const startShort = () => {
    const book = index.bookIds.has("beginner-1") ? "beginner-1" : "all";
    const first = index.data.books.find((b) => b.id === book)?.lessons[0];
    setConfig((current) => ({
      ...current,
      mode: "flash",
      book,
      lesson: first ? `${book}/${first.id}` : "all",
      reviewOnly: false,
      character: null,
    }));
    setRestartNonce((n) => n + 1);
    scrollToSection("kanji-practice-heading", true);
  };

  const kanjiCount = index.data.meta?.kanjiCount || index.data.characters.filter((c) => c.kind !== "iteration").length;
  const courseCount = index.data.meta?.courseCount || index.data.books.reduce((n, b) => n + b.lessons.length, 0);

  return (
    <div className="page jpt-page">
      <JpToolNav current="kanji" sections={SECTIONS} />
      <section className="jpt-hero">
        <div className="jpt-hero-copy">
          <p className="eyebrow">标准日本语 · 六册课文汉字</p>
          <h1>
            认得一个字，
            <br />
            也读得出它所在的词。
          </h1>
          <p className="lede">
            从原课文出现的汉字出发，看清音读、训读，再用完整词语跟读和回想。每个字都能回到课文，结合句子理解。
          </p>
          <div className="chips">
            <span className="chip">{kanjiCount} 个原文汉字</span>
            <span className="chip">{courseCount} 个课程单元</span>
            <span className="chip">音训逐条听读</span>
            <span className="chip">整词听读与练习</span>
          </div>
        </div>
        <aside className="jpt-hero-plan">
          <p className="eyebrow">给自己五分钟</p>
          <h2>从学过的一课开始</h2>
          <ol>
            <li>选一册、一课，点开熟悉的字。</li>
            <li>听完整例词，看清假名与词义。</li>
            <li>遮住读音，自己写一次。</li>
          </ol>
          <button type="button" className="btn btn-primary" onClick={startShort}>
            从初级第一课开始 →
          </button>
          <p className="jpt-muted">先记词中的读法，再逐步认识音训。</p>
        </aside>
      </section>

      <section id="characters" className="jpt-section" aria-labelledby="characters-heading">
        <div className="jpt-section-head">
          <div>
            <p className="eyebrow">01 / 按课查字</p>
            <h2 id="characters-heading">汉字索引</h2>
          </div>
          <p>搜索汉字、假名或例词；按册课缩小范围。字卡上的读音分为音读和训读，例词里的读法请在讲解中查看。</p>
        </div>
        <KanjiCatalog index={index} progress={progress} selected={selected} notice={notice} onSelect={select} />
        {character && (
          <KanjiDetail
            index={index}
            character={character}
            player={player}
            settings={settings}
            onSettings={(patch) => {
              setSettings((current) => ({ ...current, ...patch }));
              if (patch.repeats) player.stop("播放方式已更新，点击按钮即可重新播放。");
            }}
            onPlay={(word) => playWord(word)}
            onPractice={practiceCharacter}
            onBackToList={() => scrollToSection("characters")}
          />
        )}
      </section>

      <section id="reading-guide" className="jpt-section" aria-labelledby="guide-heading">
        <div className="jpt-section-head">
          <div>
            <p className="eyebrow">02 / 把字放回词里</p>
            <h2 id="guide-heading">怎样看这些读音</h2>
          </div>
        </div>
        <div className="jpt-guide-grid">
          <article className="jpt-card">
            <h3>音读、训读分开看</h3>
            <p>
              音读通常用片假名列出，训读用平假名列出。点击每条读法可听读法参考音。同一个字在不同词里可能采用不同读法；完整词语给出当前词的实际读音。字典还收录少见或历史读法，初学先记课内例词。
            </p>
          </article>
          <article className="jpt-card">
            <h3>训读中的点是什么</h3>
            <p>
              「た.べる」中的点标出送り仮名的起点：「た」对应汉字部分，「べる」写成假名。点不发音；实际单词「食べる」读作「たべる」。
            </p>
          </article>
          <article className="jpt-card">
            <h3>人名与特殊表记</h3>
            <p>
              名乘按钮播放字典收录的人名读法，不能据此确认某个人的姓名，也不代表普通词都这样读。「々」重复前一个汉字，读音随词变化。中文简体引用字不硬套日语单字音。
            </p>
          </article>
        </div>
        <p className="jpt-source">
          字表仅从六册冻结日文原文提取；中文讲解和新写例句不计入字频。标为“课内表达”的词保留原课关联，“补充例词”来自字典。例词按钮播放完整词语，播放处标明音频来源。
        </p>
        <p className="jpt-source">
          字典音训与补充词数据派生自 Jim Breen 与 EDRDG 的 KANJIDIC2、JMdict，依{" "}
          <a href="https://www.edrdg.org/edrdg/licence.html" target="_blank" rel="noopener noreferrer">
            EDRDG 许可
          </a>
          及{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">
            CC BY-SA 4.0
          </a>
          使用；本站提供中文词义及课程关联。
        </p>
      </section>

      <section id="practice" className="jpt-section" aria-labelledby="kanji-practice-heading">
        <div className="jpt-section-head">
          <div>
            <p className="eyebrow">03 / 回想与复习</p>
            <h2 id="kanji-practice-heading" tabIndex={-1}>
              把读音记进词语里
            </h2>
          </div>
          <p>每轮最多十题，不设倒计时。练习范围独立选择；答错的词进入待复习，客观题连续答对两次后移出。</p>
        </div>
        <KanjiPractice
          index={index}
          progress={progress}
          config={config}
          onConfig={(patch) => setConfig((current) => ({ ...current, ...patch }))}
          restartNonce={restartNonce}
          onRecord={(id, correct) => commit((current) => recordKanjiAnswer(current, id, correct))}
          onSelf={(id, known) => commit((current) => recordKanjiSelf(current, id, known))}
          onPlay={playWord}
          onStop={(message) => player.stop(message)}
        />
        <KanjiProgressPanel
          index={index}
          progress={progress}
          storageOK={storageOK}
          onReview={(word) => {
            const owner = index.data.characters.find((c) => c.primaryWordId === word.id || c.wordIds?.includes(word.id));
            if (owner) select(owner.character);
          }}
          onReset={() => {
            commit(() => ({}));
            toast("汉字词语记录已清空。", "ok");
            if (config.reviewOnly) setRestartNonce((n) => n + 1);
          }}
        />
      </section>

      <footer className="jpt-footer">
        <p>
          <a href={href({ page: "books", book: 5 })}>返回日语六册</a>
          <a href={href({ page: "tool", tool: "kana", rest: [], params: {} })}>复习五十音</a>
        </p>
        <p className="jpt-muted">结合词语读准，回到原句理解。</p>
      </footer>
    </div>
  );
}
