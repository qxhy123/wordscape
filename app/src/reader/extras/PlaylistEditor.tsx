// 本册播放列表编辑器（位于 PlayerPanel 的 Sheet 内）：添加当前课、浏览本册目录多选、排序移除、点击播放与按列表续播。
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, ListEnd, ListMusic, Play, Plus, Search, Trash2, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { lessonLabel } from "../../course/data";
import { useAudioSnapshot, useReadExtras } from "./context";
import { setPlaylist, usePlaylist } from "./playlist";
import "../../styles/playlist-editor.css";

interface PlaylistRow {
  id: string;
  label: string;
  title: string;
}

export function PlaylistEditor() {
  const { engine, book, index, lesson } = useReadExtras();
  const snap = useAudioSnapshot();
  const ids = usePlaylist(book.id);
  const lang = book.lang;
  const panelId = useId();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [browseOpen, setBrowseOpen] = useState(ids.length === 0);

  const catalogById = useMemo(() => new Map(index.catalog.map((c) => [c.id, c])), [index.catalog]);

  const currentRow = useMemo<PlaylistRow>(() => {
    const c = catalogById.get(lesson.id);
    return c ? { id: c.id, label: lessonLabel(lang, c), title: c.title } : { id: lesson.id, label: lessonLabel(lang, lesson), title: lesson.title };
  }, [catalogById, lang, lesson]);

  const rows = useMemo<PlaylistRow[]>(
    () =>
      ids.map((id) => {
        if (id === currentRow.id) return currentRow;
        const c = catalogById.get(id);
        return c ? { id, label: lessonLabel(lang, c), title: c.title } : { id, label: id, title: "目录中未找到该课" };
      }),
    [ids, currentRow, catalogById, lang],
  );

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return index.catalog;
    return index.catalog.filter((c) => {
      const text = [c.id, lessonLabel(lang, c), c.title, c.pairedLessonTitle, c.number, ...(c.lessonNumbers ?? [])]
        .filter((v) => v !== undefined && v !== null)
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [index.catalog, lang, query]);

  const playlistOn = snap.prefs.autoAdvance === "playlist";
  const currentInList = ids.includes(lesson.id);
  const last = rows[rows.length - 1];

  const addCurrent = () => {
    if (!currentInList) setPlaylist(book.id, [...ids, lesson.id]);
  };

  const togglePick = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addPicked = () => {
    if (!picked.size) return;
    const have = new Set(ids);
    const add = index.catalog.filter((c) => picked.has(c.id) && !have.has(c.id)).map((c) => c.id);
    if (add.length) setPlaylist(book.id, [...ids, ...add]);
    setPicked(new Set());
  };

  const move = (from: number, dir: -1 | 1) => {
    const to = from + dir;
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    [next[from], next[to]] = [next[to], next[from]];
    setPlaylist(book.id, next);
  };

  const playFromPlaylist = (id: string) => {
    if (snap.prefs.autoAdvance !== "playlist") engine.setPrefs({ autoAdvance: "playlist" });
    if (id === lesson.id) engine.playLesson();
    else engine.advanceTo(id);
  };

  return (
    <section className="pl-edit" aria-label="本册播放列表">
      <header className="pl-edit-head">
        <div className="pl-edit-heading">
          <h3 className="pl-edit-title">
            <ListMusic size={17} aria-hidden="true" /> 本册播放列表
          </h3>
          <p className="pl-edit-sub">
            {book.title} · {rows.length ? `已排 ${rows.length} 课` : "按顺序连播整册课文"}
          </p>
        </div>
        <button
          type="button"
          className={`pl-btn pl-add-current${currentInList ? " is-added" : ""}`}
          disabled={currentInList}
          title={`${currentRow.label} ${currentRow.title}`}
          onClick={addCurrent}
        >
          {currentInList ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
          {currentInList ? "当前课已在列表" : "添加当前课"}
        </button>
      </header>

      <div className={`pl-mode${playlistOn ? " is-on" : ""}`}>
        <button
          type="button"
          className="pl-switch"
          role="switch"
          aria-checked={playlistOn}
          onClick={() => engine.setPrefs({ autoAdvance: playlistOn ? "off" : "playlist" })}
        >
          <span className="pl-switch-track" aria-hidden="true">
            <span className="pl-switch-thumb" />
          </span>
          按列表续播：{playlistOn ? "开" : "关"}
        </button>
        <p className="pl-mode-note">
          {playlistOn
            ? "已开启：按列表顺序续播，到列表末尾自动停止。"
            : snap.prefs.autoAdvance === "off"
              ? "已关闭：播完当前课即停止；点击列表中的课会自动开启。"
              : "当前为其他续播方式；打开后改为按本册列表续播。"}
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="pl-empty">
          <ListMusic size={22} aria-hidden="true" />
          <p>列表还是空的。先添加当前课，或从本册目录多选要连播的课文。</p>
        </div>
      ) : (
        <ol className="pl-list">
          {rows.map((row, i) => {
            const isCurrent = row.id === lesson.id;
            const isPlaying = isCurrent && snap.playing;
            return (
              <li key={row.id} className={`pl-item${isCurrent ? " is-current" : ""}${isPlaying ? " is-playing" : ""}`}>
                <span className="pl-order" aria-hidden="true">
                  {i + 1}
                </span>
                <button
                  type="button"
                  className="pl-play"
                  aria-label={`播放 ${row.label} ${row.title}`}
                  aria-current={isCurrent ? "true" : undefined}
                  title="按列表续播并播放本课"
                  onClick={() => playFromPlaylist(row.id)}
                >
                  <span className="pl-play-icon" aria-hidden="true">
                    <Play size={14} />
                  </span>
                  <span className="pl-row-body">
                    <span className="pl-row-head">
                      <span className="pl-row-label">{row.label}</span>
                      {isCurrent && <span className="pl-tag">当前课</span>}
                      {isPlaying && <span className="pl-tag is-live">播放中</span>}
                    </span>
                    <span className="pl-row-title" lang={lang}>
                      {row.title}
                    </span>
                  </span>
                </button>
                <div className="pl-actions">
                  <button
                    type="button"
                    className="pl-icon-btn"
                    aria-label={`上移 ${row.label} ${row.title}`}
                    title="上移"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pl-icon-btn"
                    aria-label={`下移 ${row.label} ${row.title}`}
                    title="下移"
                    disabled={i === rows.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pl-icon-btn pl-remove"
                    aria-label={`移除 ${row.label} ${row.title}`}
                    title="移除"
                    onClick={() => setPlaylist(book.id, ids.filter((x) => x !== row.id))}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {rows.length > 0 && last && (
        <p className={`pl-end${playlistOn ? " is-on" : ""}`}>
          <ListEnd size={15} aria-hidden="true" />
          <span>
            列表末尾：播完第 {rows.length} 课（{last.label} {last.title}）后自动停止，不循环。
          </span>
        </p>
      )}

      <div className="pl-browse">
        <button type="button" className="pl-browse-toggle" aria-expanded={browseOpen} aria-controls={panelId} onClick={() => setBrowseOpen((v) => !v)}>
          <span>
            <Search size={15} aria-hidden="true" /> 浏览本册目录
          </span>
          <span className="pl-browse-count">
            {filteredCatalog.length} / {index.catalog.length} 课 {browseOpen ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
          </span>
        </button>
        {browseOpen && (
          <div id={panelId} className="pl-browse-body">
            <div className="pl-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={query}
                placeholder={lang === "ja" ? "按课号、标题或 R 编号筛选" : "按课号或标题筛选"}
                aria-label="按课号或标题筛选本册目录"
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" className="pl-search-clear" aria-label="清除筛选" title="清除筛选" onClick={() => setQuery("")}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="pl-pick-bar">
              <span className="pl-pick-count" aria-live="polite">
                已选 {picked.size} 课
              </span>
              {picked.size > 0 && (
                <button type="button" className="pl-text-btn" onClick={() => setPicked(new Set())}>
                  清空已选
                </button>
              )}
              <button type="button" className="pl-btn pl-btn-primary" disabled={picked.size === 0} onClick={addPicked}>
                <Plus size={14} aria-hidden="true" /> 添加所选{picked.size ? `（${picked.size}）` : ""}
              </button>
            </div>
            {filteredCatalog.length === 0 ? (
              <p className="pl-catalog-empty">没有匹配的课文，换个课号或标题试试。</p>
            ) : (
              <ul className="pl-catalog">
                {filteredCatalog.map((c) => {
                  const inList = ids.includes(c.id);
                  const isPicked = picked.has(c.id);
                  return (
                    <li key={c.id}>
                      <label className={`pl-cat-item${inList ? " is-in" : ""}${isPicked ? " is-picked" : ""}`}>
                        <input type="checkbox" checked={inList || isPicked} disabled={inList} onChange={() => togglePick(c.id)} />
                        <span className="pl-cat-body">
                          <span className="pl-cat-head">
                            <span className="pl-cat-label">{lessonLabel(lang, c)}</span>
                            <code className="pl-cat-id">{c.id}</code>
                            {inList && (
                              <span className="pl-cat-state">
                                <Check size={12} aria-hidden="true" /> 已在列表
                              </span>
                            )}
                          </span>
                          <span className="pl-cat-title" lang={lang}>
                            {c.title}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
