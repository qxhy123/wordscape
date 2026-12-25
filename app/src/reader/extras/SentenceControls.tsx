// 句卡上的听原句 / 单句循环按钮，以及盲听开关、提示条与“偷看本句”。
import { Eye, EyeOff, Pause, Repeat1, Volume2 } from "lucide-react";
import type { RawSentence } from "../../course/data";
import { sentenceText } from "../../course/data";
import { useAudioSnapshot, useBlindListening, useReadExtras } from "./context";

export function SentencePlayButton({ sentence }: { sentence: RawSentence }) {
  const { engine, book } = useReadExtras();
  const s = useAudioSnapshot();
  const r = engine.entry(sentence.id);
  const playing = s.playingId === sentence.id;
  const ja = book.lang === "ja";
  const label = r.ready ? `播放原句 ${sentence.id}：${sentenceText(sentence)}` : `${sentence.id}：${r.reason}`;
  return (
    <button
      type="button"
      className={`rd-say${playing ? " is-playing" : ""}${r.unspoken ? " is-unspoken" : ""}`}
      disabled={!r.ready}
      aria-pressed={playing}
      aria-label={label}
      title={label}
      onClick={() => (playing ? engine.stop("已暂停播放。") : engine.playSentence(sentence.id))}
    >
      {playing ? <Pause size={14} /> : <Volume2 size={14} />}
      {r.unspoken ? "无台词" : playing ? "暂停" : ja ? "播放" : "听原句"}
    </button>
  );
}

export function SentenceLoopButton({ sentence }: { sentence: RawSentence }) {
  const { engine } = useReadExtras();
  const s = useAudioSnapshot();
  const on = s.loop === "sentence" && s.loopSentenceId === sentence.id;
  return (
    <button
      type="button"
      className={`rd-say${on ? " is-playing" : ""}`}
      disabled={!engine.entry(sentence.id).ready}
      aria-pressed={on}
      title={on ? "停止单句循环" : "单句无限循环 (L)"}
      onClick={() => engine.toggleSentenceLoop(sentence.id)}
    >
      <Repeat1 size={14} />
      {on ? "循环中" : "单句循环"}
    </button>
  );
}

export function BlindToggle() {
  const { blind, toggleBlind } = useBlindListening();
  return (
    <button type="button" className={`chip-btn${blind ? " is-on" : ""}`} aria-pressed={blind} title="盲听：隐藏原文与译文，只靠耳朵 (B)" onClick={toggleBlind}>
      {blind ? <EyeOff size={14} /> : <Eye size={14} />} 盲听{blind ? "：开" : ""}
    </button>
  );
}

export function BlindBanner() {
  const { blind, toggleBlind } = useBlindListening();
  if (!blind) return null;
  return (
    <div className="rd-blind-banner" role="status">
      <span>🙈 盲听模式：原文与译文已隐藏，先听几遍再点“偷看本句”核对。</span>
      <button type="button" className="chip-btn" onClick={toggleBlind}>
        退出盲听
      </button>
    </div>
  );
}

export function SentencePeekButton({ sentenceId }: { sentenceId: string }) {
  const { blind, isPeeked, togglePeek } = useBlindListening();
  if (!blind) return null;
  const on = isPeeked(sentenceId);
  return (
    <button type="button" className={`rd-say rd-peek-btn${on ? " is-playing" : ""}`} aria-pressed={on} onClick={() => togglePeek(sentenceId)}>
      {on ? <EyeOff size={14} /> : <Eye size={14} />} {on ? "重新隐藏" : "偷看本句"}
    </button>
  );
}
