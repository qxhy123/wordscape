import { BookOpen } from "lucide-react";
import type { BookId } from "../atlas/types";
import { isJapaneseBook, sentenceText } from "../course/data";
import { JP_KEYS } from "../course/readerState";
import { AICoach } from "../reader/extras";
import "../styles/read-extras.css";
import { href } from "../lib/router";
import { itemProgress, type Draft } from "./drafts";
import { modelText, type ComposeLang, type ComposeSentence, type ExerciseItem } from "./types";

interface Props {
  book: BookId;
  lessonId: string;
  lang: ComposeLang;
  index: number;
  item: ExerciseItem;
  sentence: ComposeSentence | undefined;
  draft: Draft;
  onSentence: (item: ExerciseItem, number: 0 | 1, value: string) => void;
  onTransfer: (item: ExerciseItem, value: string) => void;
  onCheck: (item: ExerciseItem, index: number, checked: boolean) => void;
}

const LANG_WORD: Record<ComposeLang, string> = { en: "英文", ja: "日语" };

export function ExerciseCard({
  book,
  lessonId,
  lang,
  index,
  item,
  sentence,
  draft,
  onSentence,
  onTransfer,
  onCheck,
}: Props) {
  // 与原 NCEAICoach 相同的缓存作用域与 id：新概念为册号 + 题号，标日为册键 + `jp-<册键>-<题号>`。
  const scope = isJapaneseBook(book) ? JP_KEYS[book - 5] : String(book);
  const contextId = isJapaneseBook(book) ? `jp-${scope}-${item.id}` : item.id;
  const coachText = () =>
    [...draft.sentences, draft.transfer]
      .map((text, i) => (text.trim() ? `(${i + 1}) ${text.trim()}` : ""))
      .filter(Boolean)
      .join("\n");
  const readHref = (extra: { view?: "wording" | "usage" } = {}) =>
    href({ page: "read", book, lesson: lessonId, s: item.sentenceId, ...extra });

  return (
    <article className="cp-card" data-exercise-id={item.id}>
      <div className="cp-card-top">
        <span className="chip cp-focus">{item.focus === "syntax" ? "关键句法" : "关键搭配"}</span>
        <span className="cp-status muted">{itemProgress(item, draft)}</span>
      </div>

      <h2>
        {index + 1}. <span lang={lang}>{item.title}</span>
      </h2>
      <p className="cp-pattern" lang={lang}>
        {item.pattern}
      </p>
      <p className="cp-usage">{item.usage}</p>

      <div className="cp-source-row">
        <a className="cp-source-link" href={readHref({ view: "usage" })}>
          <BookOpen size={14} /> 回看课文中的用法
        </a>
        <details className="cp-details cp-source">
          <summary>原句与上下文</summary>
          <div className="cp-details-body">
            {sentence ? (
              <>
                <p className="cp-source-sentence" lang={lang}>
                  {sentenceText(sentence)}
                </p>
                {sentence.contextNote && <p className="cp-source-note">{sentence.contextNote}</p>}
                <p className="cp-source-links">
                  <a href={readHref()}>查看原句解析 {item.sentenceId}</a>
                  {sentence.deepDive ? (
                    <>
                      {" · "}
                      <a href={readHref({ view: "wording" })}>读本句用词辨析</a>
                    </>
                  ) : null}
                  {Array.isArray(sentence.usageNotes) && sentence.usageNotes.length ? (
                    <>
                      {" · "}
                      <a href={readHref({ view: "usage" })}>读语气、场合与分寸</a>
                    </>
                  ) : null}
                </p>
              </>
            ) : (
              <p className="muted">未找到原句 {item.sentenceId}。</p>
            )}
          </div>
        </details>
      </div>

      <h3 className="cp-h3">先用自己的话写</h3>
      <p className="cp-prompt">{item.prompt}</p>
      <p className="muted">情境灵感（任选，也可自选）</p>
      <ul className="cp-situations">
        {item.situations.map((situation, i) => (
          <li key={i}>{situation}</li>
        ))}
      </ul>

      {([0, 1] as const).map((number) => (
        <div className="cp-field" key={number}>
          <label htmlFor={`${item.id}-sentence-${number}`}>
            我的句子 {number + 1}
            {number ? "（联系自己的经历、计划或观点）" : "（选择一个具体情境）"}
          </label>
          <textarea
            id={`${item.id}-sentence-${number}`}
            rows={3}
            lang={lang}
            value={draft.sentences[number]}
            placeholder={`在这里写自己的${LANG_WORD[lang]}句子…`}
            onChange={(event) => onSentence(item, number, event.target.value)}
          />
        </div>
      ))}

      <fieldset className="cp-checklist">
        <legend>按目标用法自查，再修改自己的句子</legend>
        {item.checklist.map((point, checkIndex) => (
          <label className="cp-check" key={checkIndex}>
            <input
              type="checkbox"
              checked={Boolean(draft.checks[checkIndex])}
              onChange={(event) => onCheck(item, checkIndex, event.target.checked)}
            />
            <span>{point}</span>
          </label>
        ))}
      </fieldset>

      <details className="cp-details cp-models">
        <summary>对照参考例句</summary>
        <div className="cp-details-body">
          <p className="muted">例句示范目标用法。比较表达方式后，回头改进自己的句子。</p>
          {item.models.map((model, modelIndex) => (
            <div className="cp-model" key={modelIndex}>
              <p className="cp-model-sentence" lang={lang}>
                {modelText(model, lang)}
              </p>
              <p className="cp-model-zh">{model.chinese}</p>
            </div>
          ))}
        </div>
      </details>

      <div className="cp-field">
        <label htmlFor={`${item.id}-transfer`}>换一种说法，再练一句</label>
        <p className="cp-transfer-prompt">{item.transfer}</p>
        <textarea
          id={`${item.id}-transfer`}
          rows={3}
          lang={lang}
          value={draft.transfer}
          placeholder="换情境、换人称或变换形式，继续造句…"
          onChange={(event) => onTransfer(item, event.target.value)}
        />
      </div>

      <div className="cp-coach">
        <AICoach
          scope={scope}
          contextId={contextId}
          lang={lang}
          task={`${index + 1}. ${item.title}（目标结构：${item.pattern}）`}
          getText={coachText}
        />
      </div>
    </article>
  );
}
