// 跟读录音（纯本地 MediaRecorder，零上传）与 A/B 回放；整页共用一个麦克风流与录音表。
import { bindElementVolume } from "../../lib/audioVolume";

const recordings = new Map<string, { url: string }>();
let stream: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let recordingId = "";
let player: HTMLAudioElement | null = null;
let abToken = 0;
const subs = new Set<() => void>();
let version = 0;
const statusById = new Map<string, string>();

function emit() {
  version++;
  subs.forEach((f) => f());
}
export const recorderStore = {
  subscribe(f: () => void) {
    subs.add(f);
    return () => subs.delete(f);
  },
  version: () => version,
};

export const hasRecording = (sid: string) => recordings.has(sid);
export const isRecording = (sid: string) => recordingId === sid;
export const micLive = () => Boolean(stream?.getAudioTracks().some((t) => t.readyState === "live"));
export const labStatus = (sid: string) => statusById.get(sid) ?? "";

function setStatus(sid: string, text: string) {
  statusById.set(sid, text);
  emit();
}

export function stopAB() {
  abToken++;
  player?.pause();
  player = null;
}

export function releaseMic(sid?: string) {
  if (recorder?.state === "recording") recorder.stop();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (sid) setStatus(sid, "已释放麦克风。");
  else emit();
}

/** 换课 / 卸载时停止回放与录音（麦克风流保留到释放或离开页面）。 */
export function stopLabMedia() {
  stopAB();
  if (recorder?.state === "recording") recorder.stop();
}

export async function toggleRecord(sid: string, beforeStart: () => void) {
  stopAB();
  if (recorder?.state === "recording") {
    const same = recordingId === sid;
    recorder.stop();
    if (same) return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    setStatus(sid, "当前浏览器或页面环境不支持本地麦克风录音。");
    return;
  }
  beforeStart();
  try {
    if (!micLive()) stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const s = stream!;
    s.getAudioTracks().forEach((t) => (t.enabled = true));
    const chunks: Blob[] = [];
    const mr = new MediaRecorder(s);
    recorder = mr;
    recordingId = sid;
    mr.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    mr.onstop = () => {
      const prev = recordings.get(sid);
      if (prev) URL.revokeObjectURL(prev.url);
      recordings.set(sid, { url: URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || "audio/webm" })) });
      recordingId = "";
      recorder = null;
      // 保持音频流存活并静音，同页换句不再重复弹窗；点“释放麦克风”或离开页面时释放。
      stream?.getAudioTracks().forEach((t) => (t.enabled = false));
      setStatus(sid, "录音已完成（不上传），可点“原音→我的 A/B 对比”回听。");
    };
    mr.start();
    setStatus(sid, "正在录音… 读完请点“停止录音”。");
  } catch (e) {
    recordingId = "";
    releaseMic();
    setStatus(sid, `无法启动麦克风：${(e as Error).message || "权限被拒绝"}`);
  }
}

function playUrl(url: string, token: number, rate = 1) {
  return new Promise<boolean>((resolve) => {
    if (token !== abToken) return resolve(false);
    const a = new Audio();
    bindElementVolume(a, url);
    a.src = url;
    a.playbackRate = rate;
    a.preservesPitch = true;
    player = a;
    a.onended = () => resolve(token === abToken);
    a.onerror = () => resolve(false);
    a.play().catch(() => resolve(false));
  });
}

export function playFile(url: string, rate = 1) {
  stopAB();
  return playUrl(url, ++abToken, rate);
}

export async function playMine(sid: string) {
  const rec = recordings.get(sid);
  if (!rec) return;
  stopAB();
  const token = ++abToken;
  setStatus(sid, "正在回放你的跟读录音…");
  await playUrl(rec.url, token);
  if (token === abToken) setStatus(sid, "回放完成。");
}

export async function playAB(sid: string, nativeUrl: string, ja: boolean) {
  const rec = recordings.get(sid);
  if (!rec) return;
  stopAB();
  const token = ++abToken;
  setStatus(sid, `A/B 对比 ①：正在播放原声${ja ? "日语" : "美音"}…`);
  if (!(await playUrl(nativeUrl, token)) || token !== abToken) return;
  await new Promise((r) => setTimeout(r, 380));
  if (token !== abToken) return;
  setStatus(sid, "A/B 对比 ②：正在播放你的跟读录音…");
  await playUrl(rec.url, token);
  if (token === abToken) setStatus(sid, "A/B 对比播放完成，可对比连读、重音与语调。");
}

if (typeof window !== "undefined") window.addEventListener("pagehide", () => releaseMic());
