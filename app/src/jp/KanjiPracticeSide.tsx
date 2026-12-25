/* 课文汉字练习侧栏：练习方式、册课范围、形近字组。 */
import { BookOptions, LessonOptions } from "./KanjiCatalog";
import { KANJI_MODES, SHAPE_GROUPS } from "./kanjiQuiz";
import type { KanjiPracticeConfig } from "./kanjiSession";
import type { KanjiBook } from "./types";

export function KanjiPracticeSide({
  books,
  config,
  onConfig,
  onRestart,
}: {
  books: KanjiBook[];
  config: KanjiPracticeConfig;
  onConfig: (patch: Partial<KanjiPracticeConfig>) => void;
  onRestart: () => void;
}) {
  return (
    <aside className="jpt-practice-side">
      <h3>选择练习</h3>
      <div className="jpt-mode-list" role="group" aria-label="练习方式">
        {KANJI_MODES.map((option) => (
          <button
            key={option.id}
            type="button"
            className={config.mode === option.id ? "is-on" : ""}
            aria-pressed={config.mode === option.id}
            onClick={() => onConfig({ mode: option.id })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="jpt-field">
        <span>练习册别</span>
        <select
          className="jpt-select"
          value={config.book}
          onChange={(e) => onConfig({ book: e.target.value, lesson: "all", character: null })}
        >
          <BookOptions books={books} />
        </select>
      </label>
      <label className="jpt-field">
        <span>练习课程</span>
        <select
          className="jpt-select"
          value={config.lesson}
          onChange={(e) => onConfig({ lesson: e.target.value, character: null })}
        >
          <LessonOptions books={books} book={config.book} />
        </select>
      </label>
      {config.mode === "shape" && (
        <label className="jpt-field">
          <span>形近字组</span>
          <select className="jpt-select" value={config.shapeSet} onChange={(e) => onConfig({ shapeSet: e.target.value })}>
            <option value="all">可用的全部组合</option>
            {SHAPE_GROUPS.map((group, i) => (
              <option key={group.chars.join("")} value={String(i)}>
                {group.chars.join("・")}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="jpt-check">
        <input type="checkbox" checked={config.reviewOnly} onChange={(e) => onConfig({ reviewOnly: e.target.checked })} />{" "}
        只练待复习的词
      </label>
      {config.character && (
        <>
          <p className="jpt-muted">当前字：{config.character}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onConfig({ character: null })}>
            取消当前字限制
          </button>
        </>
      )}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onRestart}>
        按当前范围开始
      </button>
    </aside>
  );
}
