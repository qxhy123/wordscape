import { ArrowRight } from "lucide-react";
import { exampleLinkLabel, exampleSource, SpeakBtn, StatusPill } from "./Bits";
import { exampleLink, kanjiHref, LEVELS, wordHref } from "./data";
import { speakExample } from "./audio";
import { dateLabel, wordStatus } from "./srs";
import type { Example, KanjiIndex, VocabCard, VocabWord } from "./types";

export const kanjiChars = (text: string) => Array.from(text || "").filter((char) => /\p{Script=Han}/u.test(char));

export function readingUnits(reading: string): string[] {
  const small = new Set(Array.from("ゃゅょぁぃぅぇぉゎゕゖ"));
  const units: string[] = [];
  for (const char of Array.from(reading || "")) {
    if (/\s/.test(char)) continue;
    if (units.length && (small.has(char) || char === "ー")) units[units.length - 1] += char;
    else units.push(char);
  }
  return units;
}

const preview = (items: string[] | undefined, max: number) => {
  const list = items || [];
  const text = list.slice(0, max).join("・");
  return list.length > max ? `${text}…` : text;
};

export function ExamplesSection({ examples, loading }: { examples: Example[]; loading: boolean }) {
  if (loading) {
    return (
      <section className="jv-word-section">
        <div className="jv-section-head">
          <h2 className="jv-h2">例句</h2>
          <span className="muted">正在载入…</span>
        </div>
      </section>
    );
  }
  if (!examples.length) {
    return (
      <section className="jv-word-section">
        <div className="jv-section-head">
          <h2 className="jv-h2">例句</h2>
          <span className="muted">本地语料暂未找到</span>
        </div>
        <p className="jv-note">
          这个词还没有匹配到六册《标准日本语》课文或表达库中的原句；先把它放回教材出处和打字练习里积累，不补写没有出处的例句。
        </p>
      </section>
    );
  }
  return (
    <section className="jv-word-section">
      <div className="jv-section-head">
        <h2 className="jv-h2">例句</h2>
        <span className="muted">{examples.length} 条 · 来自本地语料</span>
      </div>
      <div className="jv-examples">
        {examples.map((example, index) => {
          const link = exampleLink(example);
          return (
            <article key={index} className="jv-example">
              <div className="jv-example-top">
                <span>{exampleSource(example)}</span>
                <SpeakBtn title="朗读例句" label="朗读" onPlay={() => speakExample(example.a, example.j)} />
              </div>
              <p className="jv-example-jp" lang="ja">
                {example.j}
              </p>
              <p className="jv-example-cn">{example.c}</p>
              {link && (
                <a className="link jv-example-link" href={link}>
                  {exampleLinkLabel(example)} <ArrowRight size={13} />
                </a>
              )}
            </article>
          );
        })}
      </div>
      <p className="jv-note">例句照录本地教材与用词讲解中的原句，保留原句标点和中文句意。</p>
    </section>
  );
}

export function KanjiSection({ word, kanji }: { word: VocabWord; kanji: KanjiIndex | null }) {
  const characters = [...new Set(kanjiChars(word.word))];
  if (!characters.length) return null;
  return (
    <section className="jv-word-section">
      <div className="jv-section-head">
        <h2 className="jv-h2">汉字拆解</h2>
        <span className="muted">{characters.length} 个字 · 可打开汉字库</span>
      </div>
      <div className="jv-kanji-cards">
        {characters.map((char) => {
          const entry = kanji?.[char];
          return (
            <a key={char} className="jv-kanji-card" href={kanjiHref(char)} title={`在汉字库查看「${char}」`}>
              <div className="jv-kanji-top">
                <b lang="ja">{char}</b>
                <span>{entry?.frequency != null ? `频 ${entry.frequency}` : "汉字库未收"}</span>
              </div>
              {entry ? (
                <>
                  <p>
                    <em>音</em>
                    <span lang="ja">{preview(entry.on, 3) || "—"}</span>
                  </p>
                  <p>
                    <em>训</em>
                    <span lang="ja">{preview(entry.kun, 3) || "—"}</span>
                  </p>
                  <p className="jv-kanji-en">{preview(entry.en, 4) || "—"}</p>
                  {entry.words?.length ? (
                    <div className="jv-kanji-words">
                      {entry.words.slice(0, 2).map((item) => (
                        <span key={item.e} lang="ja">
                          {item.e}
                          <small>{item.c}</small>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="jv-kanji-missing">汉字库暂无这个字的音训数据，仍可打开字页查看。</p>
              )}
            </a>
          );
        })}
      </div>
    </section>
  );
}

export function relatedWords(word: VocabWord, all: VocabWord[]) {
  const targetLength = Array.from(word.word).length;
  const targetKanji = new Set(kanjiChars(word.word));
  const contains: { item: VocabWord; delta: number }[] = [];
  const shared: { item: VocabWord; overlap: number }[] = [];
  for (const item of all) {
    if (item.id === word.id) continue;
    const itemLength = Array.from(item.word).length;
    if (targetLength >= 2 && itemLength >= 2 && (item.word.includes(word.word) || word.word.includes(item.word))) {
      contains.push({ item, delta: Math.abs(itemLength - targetLength) });
      continue;
    }
    if (!targetKanji.size) continue;
    const overlap = kanjiChars(item.word).filter((char) => targetKanji.has(char)).length;
    if (overlap) shared.push({ item, overlap });
  }
  contains.sort(
    (a, b) =>
      a.delta - b.delta ||
      LEVELS.indexOf(a.item.level) - LEVELS.indexOf(b.item.level) ||
      a.item.reading.localeCompare(b.item.reading, "ja"),
  );
  shared.sort(
    (a, b) =>
      b.overlap - a.overlap ||
      Number(a.item.level !== word.level) - Number(b.item.level !== word.level) ||
      Array.from(a.item.word).length - Array.from(b.item.word).length ||
      a.item.reading.localeCompare(b.item.reading, "ja"),
  );
  return { contains: contains.slice(0, 5).map((entry) => entry.item), shared: shared.slice(0, 6) };
}

function RelatedCard({ item, extra }: { item: VocabWord; extra?: string }) {
  return (
    <a className="jv-related" href={wordHref(item.id)}>
      <span className="jv-related-top">
        <b lang="ja">{item.word}</b>
        <span lang="ja">{item.reading}</span>
      </span>
      <p>{item.meanings[0] || ""}</p>
      <em>
        {item.level} · {item.pos}
        {extra ? ` · ${extra}` : ""}
      </em>
    </a>
  );
}

export function RelatedSection({ word, all }: { word: VocabWord; all: VocabWord[] }) {
  if (!all.length) return null;
  const { contains, shared } = relatedWords(word, all);
  if (!contains.length && !shared.length) return null;
  return (
    <section className="jv-word-section">
      <div className="jv-section-head">
        <h2 className="jv-h2">相关词条</h2>
        <span className="muted">按词形与汉字匹配</span>
      </div>
      {contains.length > 0 && (
        <div className="jv-related-group">
          <h3>
            包含「{word.word}」<span>{contains.length}</span>
          </h3>
          <div className="jv-related-grid">
            {contains.map((item) => (
              <RelatedCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      )}
      {shared.length > 0 && (
        <div className="jv-related-group">
          <h3>
            共享汉字<span>{shared.length}</span>
          </h3>
          <div className="jv-related-grid">
            {shared.map((entry) => (
              <RelatedCard key={entry.item.id} item={entry.item} extra={`同 ${entry.overlap} 字`} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function ProgressPanel({ card, onPractice }: { card: VocabCard | undefined; onPractice: () => void }) {
  const total = card ? card.correct + card.wrong : 0;
  const rate = total && card ? Math.round((card.correct / total) * 100) : 0;
  return (
    <section className="panel jv-aside-panel">
      <div className="panel-head">
        <h2 className="jv-h3">学习进度</h2>
        <StatusPill status={wordStatus(card)} />
      </div>
      <div className="jv-figures">
        <div>
          <b>{total ? `${rate}%` : "—"}</b>
          <span>正确率</span>
        </div>
        <div>
          <b>{card?.reps || 0}</b>
          <span>复习次数</span>
        </div>
        <div>
          <b>{card?.interval || 0}</b>
          <span>间隔天数</span>
        </div>
      </div>
      <div className="jv-bar">
        <i style={{ width: `${total ? rate : 0}%` }} />
      </div>
      <dl className="jv-info">
        <div>
          <dt>下次复习</dt>
          <dd>{card?.introduced ? dateLabel(card.due) : "还未开始"}</dd>
        </div>
        <div>
          <dt>上次作答</dt>
          <dd>{card?.last ? dateLabel(card.last) : "—"}</dd>
        </div>
        <div>
          <dt>正确 / 错误</dt>
          <dd>{card ? `${card.correct} / ${card.wrong}` : "0 / 0"}</dd>
        </div>
        <div>
          <dt>遗忘次数</dt>
          <dd>{card?.lapses || 0}</dd>
        </div>
      </dl>
      <button className="btn btn-primary jv-btn-block" type="button" onClick={onPractice}>
        单独练这个词
      </button>
    </section>
  );
}
