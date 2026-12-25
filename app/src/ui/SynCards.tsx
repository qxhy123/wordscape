import { useMemo, useState } from "react";
import type { Atlas, SynGroup, SynItem } from "../atlas/types";
import { useAtlas } from "../atlas/context";
import { contentUrl } from "../config";
import { openWord } from "../lib/router";
import { hashSeed } from "../lib/text";
import { useStore } from "../store/store";
import { Highlight } from "./EntryView";
import { Speak } from "./Speak";
import { Starred, SynSwapQuestion } from "./SynShared";
import "../styles/synonyms.css";

function itemWord(atlas: Atlas, item: SynItem): string {
  return item.w ?? atlas.byId.get(item.id)?.word ?? item.id;
}

const EXAMPLE_SUFFIX = ["", "b", "c", "d"];

/** 文件名按位置定，例句改写后不变；带上句子的指纹，浏览器才不会播旧录音。 */
function exampleAudio(group: SynGroup, index: number, k: number, en: string): string {
  const suffix = EXAMPLE_SUFFIX[k] ?? "";
  return contentUrl(`vocab/media/ex/syn-${group.id}-${index}${suffix}.mp3?v=${hashSeed(en).toString(36)}`);
}

interface SynExample {
  en: string;
  tr: string;
  url: string;
}

/** 第 1 句是 item.en/tr，其后是 item.more。 */
function itemExamples(group: SynGroup, item: SynItem, index: number): SynExample[] {
  const list: SynExample[] = [
    { en: item.en, tr: item.tr, url: exampleAudio(group, index, 0, item.en) },
  ];
  item.more?.forEach(([en, tr], i) => {
    list.push({ en, tr, url: exampleAudio(group, index, i + 1, en) });
  });
  return list;
}

function SynGroupHead({ group }: { group: SynGroup }) {
  const atlas = useAtlas();
  return (
    <span className="syn-group-head">
      <span className="syn-members" lang="en">
        {group.items.map((it) => itemWord(atlas, it)).join(" · ")}
      </span>
      <span className="syn-core">{group.core}</span>
    </span>
  );
}

function ItemExamples({
  word,
  examples,
  accent,
}: {
  word: string;
  examples: SynExample[];
  accent: "uk" | "us";
}) {
  if (examples.length === 1) {
    const ex = examples[0];
    return (
      <div className="syn-item-ex">
        <p className="syn-item-en" lang="en">
          <Highlight text={ex.en} word={word} />
          <Speak
            url={ex.url}
            text={ex.en}
            accent={accent}
            size="sm"
            className="syn-speak"
          />
        </p>
        <p className="syn-item-tr">{ex.tr}</p>
      </div>
    );
  }
  return (
    <ul className="syn-ex-list syn-item-ex-list">
      {examples.map((ex, k) => (
        <li key={k}>
          <div className="syn-ex-row">
            <div className="syn-ex-text">
              <p className="syn-item-en" lang="en">
                <Highlight text={ex.en} word={word} />
              </p>
              <p className="syn-item-tr">{ex.tr}</p>
            </div>
            <Speak
              url={ex.url}
              text={ex.en}
              accent={accent}
              size="sm"
              className="syn-speak"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function QuickExamples({
  word,
  examples,
  accent,
}: {
  word: string;
  examples: SynExample[];
  accent: "uk" | "us";
}) {
  const rows = examples.map((ex, k) => (
    <div className="lookup-pop-ex-row" key={k}>
      <div className="syn-quick-ex">
        <p className="lookup-pop-ex-en" lang="en">
          <Highlight text={ex.en} word={word} />
        </p>
        <p className="lookup-pop-ex-zh">{ex.tr}</p>
      </div>
      <Speak
        url={ex.url}
        text={ex.en}
        accent={accent}
        size="sm"
        className="syn-speak"
      />
    </div>
  ));
  return examples.length === 1 ? (
    rows[0]
  ) : (
    <ul className="syn-ex-list syn-quick-ex-list">
      {rows.map((row, k) => (
        <li key={k}>{row}</li>
      ))}
    </ul>
  );
}

function SynGroupBody({
  group,
  entryId,
}: {
  group: SynGroup;
  entryId: string;
}) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  return (
    <>
      <div className="syn-pick">
        <p className="syn-pick-zh">{group.pick}</p>
        {group.pickEn && (
          <p className="syn-pick-en" lang="en">
            <Starred text={group.pickEn} />
          </p>
        )}
      </div>
      <ul className="syn-items">
        {group.items.map((item, i) => {
          const word = itemWord(atlas, item);
          const current = item.id === entryId;
          return (
            <li
              key={item.id}
              className={`syn-item${current ? " is-current" : ""}`}
            >
              <div className="syn-item-head">
                {current ? (
                  <span className="syn-item-word" lang="en">
                    {word}
                    <span className="syn-self">本词</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="syn-item-word syn-item-link"
                    lang="en"
                    onClick={() => openWord(item.id, item.s)}
                  >
                    {word}
                  </button>
                )}
                <span className="syn-tag">{item.tag}</span>
              </div>
              <p className="syn-item-zh">{item.zh}</p>
              {item.note && (
                <p className="syn-item-note" lang="en">
                  <Starred text={item.note} />
                </p>
              )}
              <ItemExamples
                word={word}
                examples={itemExamples(group, item, i)}
                accent={accent}
              />
            </li>
          );
        })}
      </ul>
      {group.swaps.length > 0 && (
        <div className="syn-swaps">
          <h4 className="syn-swaps-title">换一换：哪个词能填进去？</h4>
          {group.swaps.map((swap, i) => (
            <SynSwapQuestion
              key={`${entryId}:${group.id}:${i}`}
              sentence={swap.en}
              tr={swap.tr}
              opts={swap.opts}
              why={swap.why}
              lang="en"
            />
          ))}
        </div>
      )}
    </>
  );
}

/** 完整词卡里的「近义词辨析」专区；第一组展开，其余折叠。 */
export function SynSection({
  entryId,
  sense,
  groups,
}: {
  entryId: string;
  sense?: number;
  groups: SynGroup[];
}) {
  const ordered = useMemo(() => {
    if (sense === undefined) return groups;
    const inContext: SynGroup[] = [];
    const rest: SynGroup[] = [];
    for (const group of groups) {
      if (group.items.some((it) => it.id === entryId && it.s === sense)) {
        inContext.push(group);
      } else {
        rest.push(group);
      }
    }
    return [...inContext, ...rest];
  }, [groups, entryId, sense]);

  if (ordered.length === 0) return null;
  const [first, ...rest] = ordered;

  return (
    <section className="block syn-section">
      <h3 className="eyebrow">近义词辨析</h3>
      <div className="syn-groups">
        <div className="syn-group">
          <SynGroupHead group={first} />
          <SynGroupBody group={first} entryId={entryId} />
        </div>
        {rest.map((group) => (
          <details key={group.id} className="syn-group syn-group-fold">
            <summary>
              <SynGroupHead group={group} />
            </summary>
            <div className="syn-group-body">
              <SynGroupBody group={group} entryId={entryId} />
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

/** 速查卡里的「近义辨析」：只放一组，含中英文口诀及逐词说明、例句与译文。 */
export function SynQuick({
  group,
  wordId,
  onNavigate,
}: {
  group: SynGroup;
  wordId: string;
  onNavigate: () => void;
}) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const navKey = `${group.id}:${wordId}`;
  const [moreOpen, setMoreOpen] = useState<{
    key: string;
    ids: Record<string, boolean>;
  }>({ key: navKey, ids: {} });
  const toggle = (id: string) =>
    setMoreOpen((prev) => {
      const ids = prev.key === navKey ? { ...prev.ids } : {};
      ids[id] = !ids[id];
      return { key: navKey, ids };
    });
  return (
    <div className="lookup-pop-section syn-quick">
      <div className="lookup-pop-sec-label">近义辨析</div>
      <div className="syn-pick syn-quick-pick">
        <p className="syn-pick-zh">{group.pick}</p>
        {group.pickEn && (
          <p className="syn-pick-en" lang="en">
            <Starred text={group.pickEn} />
          </p>
        )}
      </div>
      <ul className="syn-items syn-quick-items">
        {group.items.map((item, i) => {
          const word = itemWord(atlas, item);
          const current = item.id === wordId;
          const examples = itemExamples(group, item, i);
          const open = moreOpen.key === navKey && !!moreOpen.ids[item.id];
          const shown = open ? examples : examples.slice(0, 2);
          return (
            <li
              key={item.id}
              className={`syn-quick-item${current ? " is-current" : ""}`}
              aria-current={current ? "true" : undefined}
            >
              <div className="syn-item-head">
                {current ? (
                  <span className="syn-item-word" lang="en">
                    {word}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="syn-item-word"
                    lang="en"
                    onClick={() => {
                      onNavigate();
                      openWord(item.id, item.s);
                    }}
                  >
                    {word}
                  </button>
                )}
                <span className="syn-tag">{item.tag}</span>
              </div>
              {item.note && (
                <p className="syn-quick-note" lang="en">
                  <Starred text={item.note} />
                </p>
              )}
              <QuickExamples word={word} examples={shown} accent={accent} />
              {examples.length > 2 && (
                <button
                  type="button"
                  className="syn-more-btn"
                  aria-expanded={open}
                  onClick={() => toggle(item.id)}
                >
                  {open ? "收起" : `再看 ${examples.length - 2} 句`}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
