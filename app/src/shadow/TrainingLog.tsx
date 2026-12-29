// 影子跟读 · 本轮报告、句子切换与本课录音管理。
// 只读取 useShadow 的公开状态与操作，不额外创建音频；回听必须先完成切句再调用 play("mine")。
import { Check, EyeOff, Play, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Take } from "./storage";
import type { ShadowLine, useShadow } from "./useShadow";
import "../styles/shadow-log.css";

const pad2 = (n: number) => String(n).padStart(2, "0");

function clock(sec: number): string {
  const total = Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0;
  return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

function whenText(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return "时间未知";
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "时间未知";
  const md = `${date.getMonth() + 1}/${date.getDate()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return date.getFullYear() === new Date().getFullYear() ? md : `${date.getFullYear()}/${md}`;
}

type Trainer = ReturnType<typeof useShadow>;
type PendingPlay = { index: number; sid: string };

export function TrainingLog({ lines, trainer, hidden }: { lines: ShadowLine[]; trainer: Trainer; hidden: boolean }) {
  const { index, takes, completed, elapsed, select, play, remove, reset } = trainer;
  const [confirmSid, setConfirmSid] = useState<string | null>(null);
  const [pendingPlay, setPendingPlay] = useState<PendingPlay | null>(null);
  const cancelConfirmRef = useRef<HTMLButtonElement | null>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const restoreConfirmFocusRef = useRef(false);

  const lineIndexBySid = useMemo(() => {
    const map = new Map<string, number>();
    lines.forEach((line, i) => {
      if (!map.has(line.sid)) map.set(line.sid, i);
    });
    return map;
  }, [lines]);

  const takeBySid = useMemo(() => {
    const map = new Map<string, Take>();
    for (const take of takes) {
      const old = map.get(take.sid);
      if (!old || take.at >= old.at) map.set(take.sid, take);
    }
    return map;
  }, [takes]);

  const completedSet = useMemo(() => new Set(completed), [completed]);

  const takeRows = useMemo(
    () =>
      [...takeBySid.values()]
        .map((take) => {
          const lineIndex = lineIndexBySid.get(take.sid);
          return { take, lineIndex: lineIndex === undefined ? -1 : lineIndex };
        })
        .sort((a, b) => {
          if (a.lineIndex >= 0 && b.lineIndex >= 0) return a.lineIndex - b.lineIndex;
          if (a.lineIndex >= 0) return -1;
          if (b.lineIndex >= 0) return 1;
          return b.take.at - a.take.at;
        }),
    [takeBySid, lineIndexBySid],
  );

  // 等 select 引起索引更新后再回听，避免播放上一句。
  useEffect(() => {
    if (!pendingPlay) return;
    if (index !== pendingPlay.index) {
      setPendingPlay(null);
      return;
    }
    const line = lines[pendingPlay.index];
    const ready = line?.sid === pendingPlay.sid && takeBySid.has(pendingPlay.sid);
    setPendingPlay(null);
    if (ready) play("mine");
  }, [pendingPlay, index, lines, takeBySid, play]);

  // 打开删除确认后把焦点放到“取消”，完成键盘确认与返回。
  useEffect(() => {
    if (confirmSid) {
      cancelConfirmRef.current?.focus();
      return;
    }
    if (restoreConfirmFocusRef.current) {
      restoreConfirmFocusRef.current = false;
      deleteTriggerRef.current?.focus();
    }
  }, [confirmSid]);

  const practiced = completedSet.size;
  const total = lines.length;
  const pct = total > 0 ? Math.min(100, Math.round((practiced / total) * 100)) : 0;

  const selectLine = (targetIndex: number) => {
    setPendingPlay(null);
    setConfirmSid(null);
    select(targetIndex);
  };

  const requestPlay = (targetIndex: number, sid: string) => {
    if (targetIndex < 0 || !takeBySid.has(sid)) return;
    setConfirmSid(null);
    setPendingPlay({ index: targetIndex, sid });
    select(targetIndex);
  };

  const askDelete = (sid: string, trigger: HTMLButtonElement) => {
    deleteTriggerRef.current = trigger;
    restoreConfirmFocusRef.current = false;
    setPendingPlay(null);
    setConfirmSid(sid);
  };

  const cancelDelete = () => {
    restoreConfirmFocusRef.current = true;
    setConfirmSid(null);
  };

  const removeTake = (sid: string) => {
    restoreConfirmFocusRef.current = false;
    setPendingPlay(null);
    setConfirmSid(null);
    remove(sid);
  };

  const resetRound = () => {
    setPendingPlay(null);
    restoreConfirmFocusRef.current = false;
    setConfirmSid(null);
    reset();
  };

  return (
    <section className="shadow-log" aria-labelledby="shadow-log-title">
      <header className="sl-head">
        <div>
          <p className="eyebrow">影子跟读</p>
          <h2 id="shadow-log-title" className="sl-title">
            训练记录
          </h2>
        </div>
        {hidden && (
          <span className="chip sl-hidden" title="隐藏模式下不显示原文">
            <EyeOff size={12} aria-hidden="true" /> 原文已隐藏
          </span>
        )}
      </header>

      <section className="sl-block" aria-labelledby="shadow-log-report">
        <div className="sl-block-head">
          <h3 id="shadow-log-report">本轮报告</h3>
          <span className="sl-tag">本次</span>
          <button type="button" className="btn btn-ghost sl-reset" onClick={resetRound}>
            <RotateCcw size={13} aria-hidden="true" />
            重新开始
          </button>
        </div>
        <dl className="sl-stats">
          <div>
            <dt>已练句数</dt>
            <dd>
              {practiced}
              <small>句</small>
            </dd>
          </div>
          <div>
            <dt>训练时长</dt>
            <dd>{clock(elapsed)}</dd>
          </div>
          <div>
            <dt>完成率</dt>
            <dd>
              {pct}
              <small>%</small>
            </dd>
          </div>
        </dl>
        <div
          className="sl-meter"
          role="progressbar"
          aria-label="本轮完成率"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="sl-note">按句去重统计；重新开始只清空本轮报告。</p>
      </section>

      <section className="sl-block" aria-labelledby="shadow-log-lines">
        <div className="sl-block-head">
          <h3 id="shadow-log-lines">句子选择</h3>
          <span className="sl-meta">{total} 句</span>
        </div>
        {total === 0 ? (
          <p className="sl-empty">本课暂无可练习句子。</p>
        ) : (
          <ol className="sl-lines">
            {lines.map((line, i) => {
              const active = index === i;
              const done = completedSet.has(line.sid);
              const recorded = takeBySid.has(line.sid);
              const label = `选择第 ${i + 1} 句${done ? "，本轮已练" : ""}${recorded ? "，已有录音" : ""}`;
              return (
                <li key={`${line.sid}:${i}`}>
                  <button
                    type="button"
                    className={`sl-line${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    aria-label={label}
                    onClick={() => selectLine(i)}
                  >
                    <span className="sl-line-no">{pad2(i + 1)}</span>
                    {!hidden && <span className="sl-line-sid">{line.sid}</span>}
                    <span className="sl-line-flags">
                      {done && (
                        <span className="sl-flag is-done">
                          <Check size={11} aria-hidden="true" />
                          已练
                        </span>
                      )}
                      {recorded && <span className="sl-flag is-rec">已录</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="sl-block" aria-labelledby="shadow-log-takes">
        <div className="sl-block-head">
          <h3 id="shadow-log-takes">本课录音</h3>
          <span className="sl-tag is-history">历史</span>
          <span className="sl-meta">{takeRows.length} 条</span>
        </div>
        <p className="sl-note">每句只保留最新一条；可定位、回听或删除。</p>
        {takeRows.length === 0 ? (
          <p className="sl-empty">还没有录音。完成一次跟读后，会保存在这里。</p>
        ) : (
          <ul className="sl-takes">
            {takeRows.map(({ take, lineIndex }) => {
              const no = lineIndex >= 0 ? lineIndex + 1 : null;
              const name = no ? `第 ${no} 句` : "已移除句子";
              const current = no !== null && index === lineIndex;
              const confirming = confirmSid === take.sid;
              const duration = clock(take.duration);
              const when = whenText(take.at);
              return (
                <li key={take.sid} className={`sl-take${current ? " is-current" : ""}`}>
                  <div className="sl-take-row">
                    <button
                      type="button"
                      className="sl-take-locate"
                      disabled={no === null}
                      aria-label={no ? `定位到第 ${no} 句，录音 ${duration}，${when}` : undefined}
                      aria-current={current ? "true" : undefined}
                      title={no ? "定位到该句" : "句子已从本课移除"}
                      onClick={() => no !== null && selectLine(lineIndex)}
                    >
                      <span className="sl-take-top">
                        <span className="sl-take-no">{name}</span>
                        {!hidden && <span className="sl-take-sid">{take.sid}</span>}
                      </span>
                      <span className="sl-take-meta">
                        {duration} · {when}
                      </span>
                    </button>
                    <div className="sl-take-actions">
                      <button
                        type="button"
                        className="icon-btn sl-play"
                        disabled={no === null}
                        aria-label={no ? `回听第 ${no} 句录音` : "回听录音"}
                        title={no ? "回听本句录音" : "句子已移除"}
                        onClick={() => requestPlay(lineIndex, take.sid)}
                      >
                        <Play size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn sl-danger"
                        aria-label={no ? `删除第 ${no} 句录音` : "删除这条录音"}
                        title="删除录音"
                        onClick={(event) => askDelete(take.sid, event.currentTarget)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {confirming && (
                    <div className="sl-confirm" role="group" aria-label={`确认删除${name}录音`}>
                      <span>删除这段录音？</span>
                      <span className="sl-confirm-actions">
                        <button ref={cancelConfirmRef} type="button" className="sl-mini-btn" onClick={cancelDelete}>
                          取消
                        </button>
                        <button type="button" className="sl-mini-btn is-danger" onClick={() => removeTake(take.sid)}>
                          确认删除
                        </button>
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}
