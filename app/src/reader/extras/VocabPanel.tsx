// “本课词汇”折叠面板的共用外观：筛选标签、词条胶囊（状态 / 等级 / 释义 / 发音）、展开更多、底部入口。
import { Volume2 } from "lucide-react";
import { useState, type ReactNode } from "react";

export interface VocabChip {
  id: string;
  word: string;
  lang: "en" | "ja";
  /** 读音（日语）或空。 */
  reading?: string;
  zh: string;
  level: string;
  /** 用于配色的等级档：A1…C2。 */
  levelTone: string;
  core?: boolean;
  status: "new" | "learning" | "mastered";
  starred?: boolean;
  href: string;
  canPlay: boolean;
}
export interface VocabTab {
  id: string;
  label: string;
  words: VocabChip[];
}

export function VocabPanel({
  title,
  summary,
  head,
  tabs,
  initialTab,
  limit,
  onPlay,
  playing,
  actions,
  empty,
}: {
  title: string;
  summary: string;
  head?: ReactNode;
  tabs: VocabTab[];
  initialTab: string;
  limit: number;
  onPlay: (chip: VocabChip) => void;
  playing: string | null;
  actions: ReactNode;
  empty?: string;
}) {
  const [tabId, setTabId] = useState(initialTab);
  const [expanded, setExpanded] = useState(false);
  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0];
  const list = tab?.words ?? [];
  const shown = expanded ? list : list.slice(0, limit);
  return (
    <details className="rd-vocab">
      <summary>
        <strong>{title}</strong>
        <span className="rd-muted"> · {summary}</span>
      </summary>
      <div className="rd-vocab-body">
        {head}
        {tabs.length > 1 && (
          <div className="chips rd-vocab-tabs" role="group" aria-label="本课词汇筛选">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip-btn${t.id === tab.id ? " is-on" : ""}`}
                aria-pressed={t.id === tab.id}
                onClick={() => {
                  setTabId(t.id);
                  setExpanded(false);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
        <div className="rd-vocab-chips">
          {shown.map((w) => (
            <span key={w.id} className={`rd-vchip${w.core ? " is-core" : ""} is-${w.status}`} title={[w.core && "本课精讲收录", w.status === "mastered" && "已掌握", w.status === "learning" && "学习中"].filter(Boolean).join(" · ") || undefined}>
              <a href={w.href}>
                {w.status === "mastered" && <i className="rd-vmark is-mastered">✓</i>}
                {w.status === "learning" && <i className="rd-vmark is-learning">●</i>}
                {w.starred && <i className="rd-vmark is-star">★</i>}
                <b lang={w.lang}>{w.word}</b>
                <em className={`rd-vlevel lv-${w.levelTone}`}>{w.level}</em>
                <span>
                  {w.reading && w.reading !== w.word ? `${w.reading} · ` : ""}
                  {w.zh}
                </span>
              </a>
              {w.canPlay && (
                <button type="button" className={`rd-vplay${playing === w.id ? " is-playing" : ""}`} aria-label={`播放 ${w.word} 发音`} onClick={() => onPlay(w)}>
                  <Volume2 size={13} />
                </button>
              )}
            </span>
          ))}
          {!shown.length && <p className="rd-muted">{empty ?? "当前筛选下没有未学词条 🎉"}</p>}
        </div>
        {list.length > shown.length && (
          <p>
            <button type="button" className="chip-btn" onClick={() => setExpanded(true)}>
              展开其余 {list.length - shown.length} 个词
            </button>
          </p>
        )}
        <p className="rd-vocab-actions">{actions}</p>
      </div>
    </details>
  );
}
