/* 常用表达卡片：词语、读音、词义、用法辨析、新编例句与课文关联。 */
import { href } from "../lib/router";
import { mediaFor, type ExpressionPart } from "./expressionsModel";
import { jpReadHref } from "./shared";
import type { ExpressionEntryView, ExpressionsAudioData } from "./types";

export function ListenButton({
  audio,
  id,
  part,
  label,
  onPlay,
}: {
  audio: ExpressionsAudioData;
  id: string;
  part: ExpressionPart;
  label: string;
  onPlay: (id: string, part: ExpressionPart) => void;
}) {
  return (
    <button type="button" className="btn btn-ghost btn-sm" disabled={!mediaFor(audio, id, part)} onClick={() => onPlay(id, part)}>
      {label}
    </button>
  );
}

function Sources({ entry, bookTitles }: { entry: ExpressionEntryView; bookTitles: Map<string, string> }) {
  const refs = entry.references || [];
  if (!refs.length) {
    return <p className="jpt-muted jpt-zh">补充表达 · 未在本站收录的课文范围内找到对应形式。</p>;
  }
  return (
    <details className="jpt-expr-sources">
      <summary>课文关联 · {refs.length}处</summary>
      <ul>
        {refs.slice(0, 6).map((ref) => (
          <li key={`${ref.bookId}-${ref.sentenceId}`}>
            <a className="jpt-link" href={jpReadHref(ref.bookId, ref.lessonId, ref.sentenceId)}>
              {bookTitles.get(ref.bookId)} · {ref.lessonLabel} · {ref.sentenceId}
            </a>
            <blockquote lang="ja">{ref.text}</blockquote>
          </li>
        ))}
      </ul>
      {refs.length > 6 && <p className="jpt-muted jpt-zh">另有{refs.length - 6}处同形关联；这里先列前6处。</p>}
      <p className="jpt-muted jpt-zh">关联按课内实际形式核对，请结合原句判断本句用法。</p>
    </details>
  );
}

export function ExpressionCard({
  entry,
  audio,
  bookTitles,
  target,
  playing,
  onPlay,
  onUseCategory,
}: {
  entry: ExpressionEntryView;
  audio: ExpressionsAudioData;
  bookTitles: Map<string, string>;
  target: boolean;
  playing: boolean;
  onPlay: (id: string, part: ExpressionPart) => void;
  onUseCategory: (categoryId: string) => void;
}) {
  return (
    <article id={`entry-${entry.id}`} className={`jpt-expr-card${target ? " is-target" : ""}${playing ? " is-playing" : ""}`}>
      <h3 lang="ja">{entry.expression}</h3>
      <p className="jpt-expr-reading" lang="ja">
        {entry.reading}
      </p>
      <p className="jpt-expr-meaning jpt-zh">{entry.meaning}</p>
      <p className="jpt-muted jpt-zh">
        {entry.categoryTitle} · {entry.wordClass} · {entry.references?.length ? "有课文关联" : "补充表达"}
      </p>
      <div className="jpt-actions">
        <ListenButton audio={audio} id={entry.id} part="word" label="▶ 听词语" onPlay={onPlay} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onUseCategory(entry.categoryId)}>
          用这类造句
        </button>
        <a
          className="btn btn-ghost btn-sm"
          href={href({ page: "tool", tool: "expressions", rest: ["entry", entry.id], params: {} })}
          aria-label={`定位${entry.expression}`}
        >
          定位
        </a>
      </div>
      <details className="jpt-expr-analysis" open={target || undefined}>
        <summary>用法、区别与例句</summary>
        <dl className="jpt-zh">
          <dt>怎样搭配</dt>
          <dd>{entry.usage}</dd>
          <dt>相近表达怎么选</dt>
          <dd>{entry.contrast}</dd>
          <dt>语气与场合</dt>
          <dd>{entry.politeness}</dd>
        </dl>
        <div className="jpt-expr-example">
          <p className="jpt-muted">新编例句</p>
          <p className="jpt-expr-example-ja" lang="ja">
            {entry.example.japanese}
          </p>
          <p className="jpt-expr-reading" lang="ja">
            {entry.example.reading}
          </p>
          <p className="jpt-zh" lang="zh-CN">
            {entry.example.chinese}
          </p>
          <ListenButton audio={audio} id={entry.id} part="example" label="▶ 听例句" onPlay={onPlay} />
        </div>
        <Sources entry={entry} bookTitles={bookTitles} />
      </details>
    </article>
  );
}
