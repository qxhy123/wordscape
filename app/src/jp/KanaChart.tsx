/* 五十音图：范围切换、字形显示、听读工具条与假名详解。 */
import { useEffect, useMemo, useState } from "react";
import {
  type KanaAudioSettings,
  type KanaClipSpec,
  type KanaProgress,
} from "./kanaModel";
import type { JpAudioController } from "./useJpAudio";
import type { KanaAudioMap, KanaData, KanaItem } from "./types";

const SCRIPT_OPTIONS: { id: "both" | "hiragana" | "katakana"; label: string }[] = [
  { id: "both", label: "平片对照" },
  { id: "hiragana", label: "平假名" },
  { id: "katakana", label: "片假名" },
];

function groupItems(data: KanaData, groupId: string): string[] {
  const group = data.groups.find((item) => item.id === groupId);
  return (group?.rows || []).flatMap((row) => row.items.filter((id): id is string => Boolean(id)));
}

export function KanaChart({
  data,
  byId,
  audioMap,
  progress,
  player,
  settings,
  onSettings,
  focus,
  onPlayClips,
}: {
  data: KanaData;
  byId: Map<string, KanaItem>;
  audioMap: KanaAudioMap;
  progress: KanaProgress;
  player: JpAudioController;
  settings: KanaAudioSettings;
  onSettings: (patch: Partial<KanaAudioSettings>) => void;
  focus?: { id: string; n: number };
  onPlayClips: (clips: KanaClipSpec[]) => void;
}) {
  const initial = focus && byId.has(focus.id) ? focus.id : "a";
  const [selectedId, setSelectedId] = useState(initial);
  const [groupId, setGroupId] = useState(byId.get(initial)?.group || "basic");
  const [script, setScript] = useState<"both" | "hiragana" | "katakana">("both");
  const [romajiHidden, setRomajiHidden] = useState(false);
  const [rowIndex, setRowIndex] = useState(0);

  useEffect(() => {
    if (!focus) return;
    const item = byId.get(focus.id);
    if (!item) return;
    setSelectedId(item.id);
    setGroupId((current) => {
      if (current === item.group) return current;
      setRowIndex(0);
      return item.group;
    });
  }, [focus, byId]);

  // 连读一行时，详解卡随正在播放的假名切换。
  useEffect(() => {
    if (player.activeKey && byId.has(player.activeKey)) setSelectedId(player.activeKey);
  }, [player.activeKey, byId]);

  const group = useMemo(
    () => data.groups.find((item) => item.id === groupId) || data.groups[0],
    [data.groups, groupId],
  );
  const selected = byId.get(selectedId) || data.items[0];
  const columns = group?.id === "contracted" ? ["ゃ · ya", "ゅ · yu", "ょ · yo"] : ["あ · a", "い · i", "う · u", "え · e", "お · o"];
  const rows = group?.rows || [];
  const safeRowIndex = Math.min(rowIndex, Math.max(0, rows.length - 1));

  const pickCell = (item: KanaItem) => {
    setSelectedId(item.id);
    onPlayClips([{ key: item.id, label: `${item.hiragana}／${item.katakana}`, highlight: item.id }]);
  };

  const changeGroup = (nextId: string) => {
    player.stop();
    setGroupId(nextId);
    setRowIndex(0);
    if (!groupItems(data, nextId).includes(selectedId)) {
      const first = groupItems(data, nextId)[0];
      if (first) setSelectedId(first);
    }
  };

  const playRow = () => {
    const row = rows[safeRowIndex];
    if (!row) return;
    const clips: KanaClipSpec[] = [];
    for (const id of row.items) {
      const item = id ? byId.get(id) : undefined;
      if (item) clips.push({ key: item.id, label: `${item.hiragana}／${item.katakana}`, highlight: item.id });
    }
    onPlayClips(clips);
  };

  const detailWord = selected?.word;
  const credit = selected ? audioMap[`word-${selected.id}`]?.label : "";
  const groupTitle = data.groups.find((item) => item.id === selected?.group)?.title || "";

  return (
    <>
      <div className="jpt-tools">
        <label className="jpt-field">
          <span>学习范围</span>
          <select className="jpt-select" value={groupId} onChange={(event) => changeGroup(event.target.value)}>
            {data.groups.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <div className="jpt-field">
          <span className="jpt-field-label">字形显示</span>
          <div className="segmented" role="group" aria-label="字形显示">
            {SCRIPT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={script === option.id ? "is-on" : ""}
                aria-pressed={script === option.id}
                onClick={() => setScript(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-pressed={romajiHidden}
          onClick={() => setRomajiHidden((value) => !value)}
        >
          {romajiHidden ? "显示罗马字" : "遮住罗马字"}
        </button>
      </div>
      <p className="jpt-muted">{group?.description}</p>
      <div className="jpt-audio-bar">
        <label className="jpt-field">
          <span>连读哪一行</span>
          <select className="jpt-select" value={safeRowIndex} onChange={(event) => setRowIndex(Number(event.target.value))}>
            {rows.map((row, index) => (
              <option key={`${row.label}-${index}`} value={index}>
                {row.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-primary btn-sm" onClick={playRow}>
          ▶ 播放这一行
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => player.stop("已停止播放。")}>
          停止播放
        </button>
        <label className="jpt-field">
          <span>播放速度</span>
          <select className="jpt-select" value={settings.speed} onChange={(event) => onSettings({ speed: Number(event.target.value) })}>
            <option value={1}>正常</option>
            <option value={0.8}>慢一点 · 0.8×</option>
          </select>
        </label>
        <label className="jpt-field">
          <span>播放方式</span>
          <select className="jpt-select" value={settings.repeats} onChange={(event) => onSettings({ repeats: Number(event.target.value) })}>
            <option value={3}>跟读 · 重复三遍</option>
            <option value={1}>单遍听音</option>
          </select>
        </label>
        <label className="jpt-field">
          <span>每遍后的跟读时间</span>
          <select className="jpt-select" value={settings.gap} onChange={(event) => onSettings({ gap: Number(event.target.value) })}>
            <option value={1200}>1.2 秒</option>
            <option value={2000}>2 秒</option>
            <option value={700}>0.7 秒</option>
          </select>
        </label>
      </div>
      <p className={`jpt-status is-${player.status.tone}`} role="status" aria-live="polite">
        {player.status.text}
      </p>
      <div
        className={`jpt-kana-grid${romajiHidden ? " is-romaji-hidden" : ""}`}
        data-script={script}
      >
        <div className="jpt-kana-row jpt-kana-head" style={{ gridTemplateColumns: `minmax(64px, 0.7fr) repeat(${columns.length}, minmax(0, 1fr))` }}>
          <span aria-hidden="true" />
          {columns.map((column) => (
            <span key={column}>{column}</span>
          ))}
        </div>
        {rows.map((row) => (
          <div
            key={row.label}
            className="jpt-kana-row"
            style={{ gridTemplateColumns: `minmax(64px, 0.7fr) repeat(${columns.length}, minmax(0, 1fr))` }}
          >
            <span className="jpt-row-label">{row.label}</span>
            {row.items.map((id, index) => {
              if (!id) {
                return (
                  <span key={`empty-${index}`} className="jpt-kana-empty" aria-label="无常用假名">
                    —
                  </span>
                );
              }
              const item = byId.get(id);
              if (!item) return <span key={`missing-${index}`} className="jpt-kana-empty">—</span>;
              const known = (progress[item.id]?.streak || 0) >= 2;
              const playing = player.activeKey === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`jpt-kana-cell${selectedId === item.id ? " is-selected" : ""}${known ? " is-known" : ""}${playing ? " is-playing" : ""}`}
                  aria-label={`${item.hiragana}、${item.katakana}，点击听读音`}
                  aria-pressed={selectedId === item.id}
                  onClick={() => pickCell(item)}
                >
                  {script !== "katakana" && (
                    <span className="jpt-kana-hira" lang="ja">
                      {item.hiragana}
                    </span>
                  )}
                  {script !== "hiragana" && (
                    <span className="jpt-kana-kata" lang="ja">
                      {item.katakana}
                    </span>
                  )}
                  <span className="jpt-kana-romaji">{item.romaji}</span>
                  <span
                    className="jpt-mastery-dot"
                    aria-label={known ? "已连续答对两次" : "尚未连续答对两次"}
                    title={known ? "已连续答对两次" : "尚未连续答对两次"}
                  />
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {selected && detailWord && (
        <article className="jpt-kana-detail" aria-label="当前假名的发音与例词">
          <div className="jpt-detail-glyphs" lang="ja">
            <span>{selected.hiragana}</span>
            <span>{selected.katakana}</span>
            <small>{selected.romaji}</small>
          </div>
          <div className="jpt-detail-copy">
            <h3>
              {selected.row} · {groupTitle}
            </h3>
            <p>{selected.hint}</p>
            <p className="jpt-detail-word">
              <strong lang="ja">{detailWord.japanese}</strong>{" "}
              <span lang="ja">{detailWord.reading}</span> · {detailWord.chinese}
            </p>
            <div className="jpt-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  onPlayClips(
                    [{ key: selected.id, label: `${selected.hiragana}／${selected.katakana}`, highlight: selected.id }],
                  )
                }
              >
                ▶ 再听这个音
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  onPlayClips(
                    [{ key: `word-${selected.id}`, label: detailWord.japanese, highlight: selected.id }],
                  )
                }
              >
                ▶ 听例词
              </button>
            </div>
            {credit && <p className="jpt-credit">例词读音：{credit}</p>}
          </div>
        </article>
      )}
    </>
  );
}

