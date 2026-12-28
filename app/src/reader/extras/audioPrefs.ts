// 课文听读偏好（沿用原站 localStorage['nce-reader-state-v1'].audioPrefs）与逐句录音条目判定。
import { contentUrl } from "../../config";
import type { AudioEntry, CourseIndex, RawLesson, RawSentence } from "../../course/data";
import { readerState, updateReaderState } from "../../course/readerState";

export type AudioSpeed = "0.6" | "0.8" | "1" | "1.2" | "1.5";
export type AutoAdvance = "off" | "next" | "completed" | "playlist";
export interface AudioPrefs {
  speed: AudioSpeed;
  repetitions: "1" | "3";
  preferredStyle: "natural" | "classic";
  shadowGap: boolean;
  autoFollow: boolean;
  autoAdvance: AutoAdvance;
  sleepMinutes: "0" | "15" | "30" | "45" | "60";
}

const DEFAULTS: AudioPrefs = {
  speed: "1",
  repetitions: "1",
  preferredStyle: "natural",
  shadowGap: false,
  autoFollow: true,
  autoAdvance: "off",
  sleepMinutes: "0",
};

export function loadAudioPrefs(): AudioPrefs {
  const raw = (readerState().audioPrefs || {}) as Partial<Record<keyof AudioPrefs, unknown>>;
  const pick = <K extends keyof AudioPrefs>(k: K, allowed: readonly AudioPrefs[K][]): AudioPrefs[K] =>
    allowed.includes(raw[k] as AudioPrefs[K]) ? (raw[k] as AudioPrefs[K]) : DEFAULTS[k];
  return {
    speed: pick("speed", ["0.6", "0.8", "1", "1.2", "1.5"]),
    repetitions: pick("repetitions", ["1", "3"]),
    preferredStyle: pick("preferredStyle", ["natural", "classic"]),
    shadowGap: raw.shadowGap === true,
    autoFollow: raw.autoFollow !== false,
    autoAdvance: pick("autoAdvance", ["off", "next", "completed", "playlist"]),
    sleepMinutes: pick("sleepMinutes", ["0", "15", "30", "45", "60"]),
  };
}

export function saveAudioPrefs(p: AudioPrefs) {
  updateReaderState((s) => {
    s.audioPrefs = { ...p };
  });
}

/** 课文全部句子（按原文顺序）。 */
export const lessonSentences = (lesson: RawLesson): RawSentence[] => lesson.paragraphs.flatMap((p) => p.sentences || []);

export type Style = "natural" | "classic";
export interface EntryResult {
  ready: boolean;
  unspoken?: boolean;
  reason?: string;
  entry?: AudioEntry;
  url?: string;
}

export function entryFor(index: CourseIndex, style: Style, sid: string): EntryResult {
  const table = style === "natural" ? index.audio.natural : index.audio.classic;
  const e = table?.[sid];
  if (!e) return { ready: false, reason: "本句暂无朗读音频" };
  if (e.kind === "pause" || e.kind === "gesture") return { ready: false, unspoken: true, reason: "原文此处为无台词表记，不朗读", entry: e };
  if (e.kind !== "speech" || !e.path) return { ready: false, reason: "本句录音尚未生成" };
  return { ready: true, entry: e, url: contentUrl(e.path) };
}

export interface Selection {
  style: Style;
  naturalReady: boolean;
  classicReady: boolean;
  complete: boolean;
  fallback: boolean;
  spoken: number;
  unspoken: number;
}

function summarize(index: CourseIndex, style: Style, sentences: RawSentence[]) {
  let spoken = 0;
  let unspoken = 0;
  let ready = true;
  for (const s of sentences) {
    const r = entryFor(index, style, s.id);
    if (r.unspoken) unspoken++;
    else if (r.ready) spoken++;
    else ready = false;
  }
  return { ready: ready && spoken > 0, spoken, unspoken };
}

/** 选择朗读风格：日语只有 natural 一套；英语优先偏好，偏好不完整时回退另一套。 */
export function selectionFor(index: CourseIndex, sentences: RawSentence[], preferred: Style, ja: boolean): Selection {
  const nat = summarize(index, "natural", sentences);
  if (ja) return { style: "natural", naturalReady: nat.ready, classicReady: false, complete: nat.ready, fallback: false, spoken: nat.spoken, unspoken: nat.unspoken };
  const cls = summarize(index, "classic", sentences);
  let style: Style = preferred;
  let fallback = false;
  if (preferred === "natural" && !nat.ready && cls.ready) (style = "classic"), (fallback = true);
  if (preferred === "classic" && !cls.ready && nat.ready) (style = "natural"), (fallback = true);
  const s = style === "natural" ? nat : cls;
  return { style, naturalReady: nat.ready, classicReady: cls.ready, complete: s.ready, fallback, spoken: s.spoken, unspoken: s.unspoken };
}

export function sourceLabel(e: AudioEntry, ja: boolean) {
  const type = e.type === "synthesis" ? "合成朗读" : e.type === "recording" ? "真人录音" : "朗读音频";
  const label = e.label || (ja ? "本地日语音频" : "本地美式英语音频");
  return label.includes(type) ? label : `${type} · ${label}`;
}

export function styleNote(sel: Selection, ja: boolean) {
  if (ja) return sel.complete ? "日语朗读：逐句播放本课原文录音，可配合每句 3 遍、留白跟读练习。" : "本课部分句子暂无朗读音频，可逐句播放已有录音。";
  const base =
    sel.style === "natural"
      ? "自然美音：语速与连读更接近真实对话，适合整体听感与跟读。"
      : "清晰美音：发音更清楚、停顿更明显，适合逐词听写与慢速跟读。";
  return sel.fallback ? `${base}（偏好的朗读风格尚未覆盖本课，已自动切换。）` : base;
}

export function initialStatus(sel: Selection, ja: boolean) {
  if (!sel.complete) return "本课录音尚不完整：可逐句播放已有录音。";
  return `本课共 ${sel.spoken} 句可朗读${sel.unspoken ? `，另有 ${sel.unspoken} 处无台词表记` : ""}。点“连读整课”按原文顺序播放，或点句卡里的${ja ? "播放" : "听原句"}按钮。`;
}
