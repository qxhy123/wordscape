// 句卡折叠区：🎙 跟读录音与听写练习（原 assets/study-lab.js）。
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RawSentence } from "../../course/data";
import { sentenceText } from "../../course/data";
import { logActivity } from "../../course/readerState";
import { useReadExtras } from "./context";
import { DiffView } from "./DiffView";
import { hasRecording, isRecording, labStatus, micLive, playAB, playFile, playMine, recorderStore, releaseMic, stopLabMedia, toggleRecord } from "./recorder";

export function StudyLab({ sentence }: { sentence: RawSentence }) {
  const { engine, book, lesson } = useReadExtras();
  useSyncExternalStore(recorderStore.subscribe, recorderStore.version);
  const sid = sentence.id;
  const ja = book.lang === "ja";
  const target = sentenceText(sentence);
  const nativeUrl = engine.entry(sid).url ?? "";
  const [dict, setDict] = useState(false);
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const rec = isRecording(sid);
  const has = hasRecording(sid);

  useEffect(() => () => stopLabMedia(), [lesson.id]);
  useEffect(() => {
    if (dict) input.current?.focus();
  }, [dict]);

  const native = (rate: number) => {
    if (!nativeUrl) return;
    engine.stop();
    void playFile(nativeUrl, rate);
  };
  const check = () => {
    if (!text.trim()) return setEmpty(true);
    setEmpty(false);
    setChecked(text);
    logActivity(ja ? "jp" : "dictate");
  };

  return (
    <details className="rd-lab">
      <summary>🎙 跟读录音与听写练习</summary>
      <div className="rd-lab-bar">
        <button type="button" className={`chip-btn${dict ? " is-on" : ""}`} aria-expanded={dict} onClick={() => setDict(!dict)}>
          ✍ 听写本句
        </button>
        <button
          type="button"
          className={`chip-btn${rec ? " is-on rd-rec" : ""}`}
          aria-pressed={rec}
          onClick={() => void toggleRecord(sid, () => engine.stop("开始跟读录音，已暂停课文朗读。"))}
        >
          {rec ? "⏹ 停止录音" : has ? "🎙 重录跟读" : "🎙 跟读录音"}
        </button>
        {has && (
          <button type="button" className="chip-btn" onClick={() => (engine.stop(), void playMine(sid))}>
            ▶ 回放我的录音
          </button>
        )}
        {has && nativeUrl && (
          <button type="button" className="chip-btn is-on" onClick={() => (engine.stop(), void playAB(sid, nativeUrl, ja))}>
            🔁 原音→我的 A/B 对比
          </button>
        )}
        {micLive() && (
          <button type="button" className="chip-btn" title="结束本轮跟读并关闭浏览器麦克风占用" onClick={() => releaseMic(sid)}>
            🔇 释放麦克风
          </button>
        )}
        <span className="rd-lab-status">{labStatus(sid)}</span>
      </div>
      {dict && (
        <div className="rd-lab-dict">
          <div className="rd-lab-dict-row">
            <input
              ref={input}
              type="text"
              value={text}
              lang={ja ? "ja" : "en"}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={`听原句后在这里${ja ? "输入日文整句" : "听写整句"}（Enter 核对 · Alt+R 重听 · Alt+S 慢速）`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  check();
                } else if (e.altKey && e.code === "KeyR") {
                  e.preventDefault();
                  native(1);
                } else if (e.altKey && e.code === "KeyS") {
                  e.preventDefault();
                  native(0.8);
                }
              }}
            />
            {nativeUrl && (
              <>
                <button type="button" className="chip-btn" title="重听原句 (Alt+R)" onClick={() => native(1)}>
                  🔊 重听
                </button>
                <button type="button" className="chip-btn" title="0.8× 慢速重听 (Alt+S)" onClick={() => native(0.8)}>
                  🐢 慢速
                </button>
              </>
            )}
            <button type="button" className="btn btn-terra rd-lab-check" onClick={check}>
              核对逐{ja ? "字" : "词"} Diff
            </button>
          </div>
          {empty && <p className="rd-muted">请先输入听写内容。</p>}
          {checked !== null && !empty && <DiffView target={target} user={checked} />}
        </div>
      )}
    </details>
  );
}
