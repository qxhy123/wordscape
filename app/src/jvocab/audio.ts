// 日语发音：优先播放旧站点已有的本地录音（kanji/kana/expressions/单词音频），
// 没有录音或选择浏览器语音时退回 Web Speech（ja-JP）。
import { contentUrl } from "../config";
import { exampleAudioUrl, loadAudio } from "./data";
import { getVocabState } from "./store";

let audioEl: HTMLAudioElement | null = null;
/** 当前播放的收尾函数：被新播放或 stopSpeech 打断时调用，保证上一段的 Promise 总会结束。 */
let settleCurrent: (() => void) | null = null;

function getAudio(): HTMLAudioElement {
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.preload = "none";
  }
  return audioEl;
}

export function stopSpeech(): void {
  const settle = settleCurrent;
  settleCurrent = null;
  if (audioEl) {
    audioEl.onended = null;
    audioEl.onerror = null;
    audioEl.pause();
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  settle?.();
}

function browserSpeak(text: string, rate: number, done: () => void): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) {
    done();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ja-JP";
  utterance.rate = rate;
  const voices = window.speechSynthesis.getVoices().filter((voice) => /^ja([-_]|$)/i.test(voice.lang));
  const best =
    voices.find((voice) => /google|microsoft/i.test(voice.name)) ||
    voices.find((voice) => /kyoko|o-ren|otoya|nanami|haruka|ayumi|ichiro|keita/i.test(voice.name)) ||
    voices[0];
  if (best) utterance.voice = best;
  utterance.onend = done;
  utterance.onerror = done;
  window.speechSynthesis.speak(utterance);
}

/** 播放一段发音：有可用录音（且未设为浏览器语音，或 forceUrl）时播录音，失败或没有时用浏览器日语语音。 */
export function speak(options: { url?: string | null; text: string; rate?: number; forceUrl?: boolean }): Promise<void> {
  stopSpeech();
  const settings = getVocabState().settings;
  const rate = options.rate ?? settings.rate ?? 0.9;
  // tsconfig lib 为 ES2022（无 Promise.withResolvers），只能用执行器形式取出 resolve。
  let resolve: () => void = () => {};
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    if (settleCurrent === done) settleCurrent = null;
    resolve();
  };
  settleCurrent = done;
  const url = options.url && (options.forceUrl || settings.voice !== "browser") ? options.url : "";
  if (!url) {
    browserSpeak(options.text, rate, done);
    return promise;
  }
  const el = getAudio();
  let fellBack = false;
  const fallback = () => {
    if (finished || fellBack) return;
    fellBack = true;
    el.onended = null;
    el.onerror = null;
    browserSpeak(options.text, rate, done);
  };
  el.onended = done;
  el.onerror = fallback;
  el.src = url;
  el.playbackRate = rate;
  el.play().catch((error: unknown) => {
    // 自动播放被拦截（NotAllowedError）时不退回语音合成，避免页面突然出声。
    if (error instanceof DOMException && error.name === "NotAllowedError") done();
    else fallback();
  });
  return promise;
}

/** 朗读词条：读取音频索引（首次调用时懒加载）并播放录音。 */
export async function speakWord(wordId: string, text: string): Promise<void> {
  let url: string | null = null;
  try {
    const path = (await loadAudio()).entries[wordId]?.path;
    if (path) url = contentUrl(path);
  } catch {
    url = null;
  }
  return speak({ url, text });
}

/** 朗读例句：课文原句带整句录音（japanese/sentence-audio/audio），其余退回浏览器语音。 */
export function speakExample(audioId: string | undefined, text: string): Promise<void> {
  return speak({ url: exampleAudioUrl(audioId) || null, text, forceUrl: true });
}

export function speakJapaneseText(text: string): Promise<void> {
  return speak({ text });
}
