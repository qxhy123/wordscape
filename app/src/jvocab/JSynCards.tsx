import { useMemo, useState } from "react";
import { contentUrl } from "../config";
import { hashSeed } from "../lib/text";
import { Starred, SynSwapQuestion } from "../ui/SynShared";
import { useShardGroups } from "../ui/synonyms";
import { speak } from "./audio";
import { SpeakBtn } from "./Bits";
import { wordHref } from "./data";
import type { JSynGroup, JSynItem } from "./types";
import "../styles/synonyms.css";

const EMPTY: JSynGroup[] = [];
const EXAMPLE_SUFFIX = ["", "b", "c", "d"];

/** 录音按位置命名，?v= 带句子的指纹，例句改写后不会播到旧录音。 */
function exampleAudio(groupId: string, index: number, k: number, text: string): string {
  const suffix = EXAMPLE_SUFFIX[k] ?? "";
  return `${contentUrl(`japanese/vocab/audio/syn/${groupId}-${index}${suffix}.mp3`)}?v=${hashSeed(text).toString(36)}`;
}

/** 该词条所在的日语近义词辨析组；数据未到或失败时为空数组。 */
export function useJSynGroups(id: string | null | undefined): JSynGroup[] {
  const groups = useShardGroups<JSynGroup>("jsyn", id);
  return useMemo(
    () => (id ? groups.filter((group) => group.items.some((item) => item.id === id)) : EMPTY),
    [groups, id],
  );
}

/** 高亮句中词形第一次出现的位置。 */
function JSynHighlight({ text, form }: { text: string; form: string }) {
  const at = form ? text.indexOf(form) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{form}</mark>
      {text.slice(at + form.length)}
    </>
  );
}

/** 词头 + 读音（与词头相同时不显示）+ 侧重点；当前词只显示文字，词库没有的词（x-）不做链接。 */
function JSynHead({
  item,
  current,
  self,
  onNavigate,
}: {
  item: JSynItem;
  current: boolean;
  self?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className="syn-item-head">
      {current ? (
        <span className="syn-item-word" lang="ja">
          {item.w}
          {self && <span className="syn-self">本词</span>}
        </span>
      ) : item.id.startsWith("x-") ? (
        <span className="syn-item-word" lang="ja">
          {item.w}
        </span>
      ) : (
        <a className="syn-item-word syn-item-link" lang="ja" href={wordHref(item.id)} onClick={onNavigate}>
          {item.w}
        </a>
      )}
      {item.r && item.r !== item.w && (
        <span className="syn-item-reading" lang="ja">
          {item.r}
        </span>
      )}
      <span className="syn-tag">{item.tag}</span>
    </div>
  );
}

function JSynExamples({ group, item, index }: { group: JSynGroup; item: JSynItem; index: number }) {
  return (
    <ul className="syn-ex-list syn-item-ex-list">
      {item.ex.map(([ja, zh, form], k) => (
        <li key={k}>
          <div className="syn-ex-row">
            <div className="syn-ex-text">
              <p className="syn-item-en" lang="ja">
                <JSynHighlight text={ja} form={form} />
              </p>
              <p className="syn-item-tr">{zh}</p>
            </div>
            <SpeakBtn
              className="syn-speak"
              iconSize={14}
              title="朗读例句"
              onPlay={() => speak({ url: exampleAudio(group.id, index, k, ja), text: ja, forceUrl: true })}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function JSynGroupBody({ group, entryId }: { group: JSynGroup; entryId: string }) {
  return (
    <>
      <div className="syn-pick">
        <p className="syn-pick-zh">{group.pick}</p>
        {group.pickJa && (
          <p className="syn-pick-ja" lang="ja">
            <Starred text={group.pickJa} />
          </p>
        )}
      </div>
      <ul className="syn-items">
        {group.items.map((item, i) => {
          const current = item.id === entryId;
          return (
            <li key={item.id} className={`syn-item${current ? " is-current" : ""}`}>
              <JSynHead item={item} current={current} self />
              <p className="syn-item-zh">{item.zh}</p>
              {item.note && (
                <p className="syn-item-note" lang="ja">
                  <Starred text={item.note} />
                </p>
              )}
              <JSynExamples group={group} item={item} index={i} />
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
              sentence={swap.j}
              tr={swap.tr}
              opts={swap.opts}
              why={swap.why}
              lang="ja"
            />
          ))}
        </div>
      )}
    </>
  );
}

function JSynGroupHead({ group }: { group: JSynGroup }) {
  return (
    <span className="syn-group-head">
      <span className="syn-members" lang="ja">
        {group.items.map((item) => item.w).join(" · ")}
      </span>
      <span className="syn-core">{group.core}</span>
    </span>
  );
}

/** 完整词卡里的「近义词辨析」专区；第一组展开，其余折叠。 */
export function JSynSection({ entryId, groups }: { entryId: string; groups: JSynGroup[] }) {
  if (groups.length === 0) return null;
  const [first, ...rest] = groups;
  return (
    <section className="jv-word-section syn-section syn-section-ja">
      <div className="jv-section-head">
        <h2 className="jv-h2">近义词辨析</h2>
        <span className="muted">{groups.length} 组</span>
      </div>
      <div className="syn-groups">
        <div className="syn-group">
          <JSynGroupHead group={first} />
          <JSynGroupBody group={first} entryId={entryId} />
        </div>
        {rest.map((group) => (
          <details key={group.id} className="syn-group syn-group-fold">
            <summary>
              <JSynGroupHead group={group} />
            </summary>
            <div className="syn-group-body">
              <JSynGroupBody group={group} entryId={entryId} />
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

function JSynQuickItem({
  group,
  item,
  index,
  wordId,
  onNavigate,
}: {
  group: JSynGroup;
  item: JSynItem;
  index: number;
  wordId: string;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const current = item.id === wordId;
  const shown = open ? item.ex : item.ex.slice(0, 1);
  return (
    <li className={`syn-quick-item${current ? " is-current" : ""}`} aria-current={current ? "true" : undefined}>
      <JSynHead item={item} current={current} onNavigate={onNavigate} />
      {item.note && (
        <p className="syn-quick-note" lang="ja">
          <Starred text={item.note} />
        </p>
      )}
      <ul className="syn-ex-list syn-quick-ex-list">
        {shown.map(([ja, zh, form], k) => (
          <li key={k}>
            <div className="lookup-pop-ex-row">
              <div className="syn-quick-ex">
                <p className="lookup-pop-ex-en" lang="ja">
                  <JSynHighlight text={ja} form={form} />
                </p>
                <p className="lookup-pop-ex-zh">{zh}</p>
              </div>
              <SpeakBtn
                className="syn-speak"
                iconSize={13}
                title="朗读例句"
                onPlay={() => speak({ url: exampleAudio(group.id, index, k, ja), text: ja, forceUrl: true })}
              />
            </div>
          </li>
        ))}
      </ul>
      {item.ex.length > 1 && (
        <button
          type="button"
          className="syn-more-btn"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "收起" : `再看 ${item.ex.length - 1} 句`}
        </button>
      )}
    </li>
  );
}

/** 点词弹卡里的「近义辨析」：只放第一组，逐词先露 1 句例句，其余可展开。 */
export function JSynQuick({
  group,
  wordId,
  onNavigate,
}: {
  group: JSynGroup;
  wordId: string;
  onNavigate: () => void;
}) {
  return (
    <div className="lookup-pop-section syn-quick">
      <div className="lookup-pop-sec-label">近义辨析</div>
      <div className="syn-pick syn-quick-pick">
        <p className="syn-pick-zh">{group.pick}</p>
        {group.pickJa && (
          <p className="syn-pick-ja" lang="ja">
            <Starred text={group.pickJa} />
          </p>
        )}
      </div>
      <ul className="syn-items syn-quick-items">
        {group.items.map((item, i) => (
          <JSynQuickItem key={item.id} group={group} item={item} index={i} wordId={wordId} onNavigate={onNavigate} />
        ))}
      </ul>
    </div>
  );
}
