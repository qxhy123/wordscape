// 影子跟读本地媒体层：麦克风准备、原声/录音回放与限时本地录音。
// 录音仅存在于本机 Blob 中，不进行任何上传。
import { bindElementVolume } from "../lib/audioVolume";

const MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

const LOAD_WATCHDOG_MS = 15000;
const STOP_WATCHDOG_MS = 1500;
const MAX_PLAY_WATCHDOG_MS = 600000;

interface PrepareEntry {
  epoch: number;
  promise: Promise<void>;
  reject: (err: Error) => void;
}

interface ActiveRecording {
  finish: () => void;
  cancel: (err: Error) => void;
}

interface ActivePlay {
  cancel: (err: Error) => void;
}

function abortError(): DOMException {
  return new DOMException("已取消", "AbortError");
}

function errorName(err: unknown): string {
  return typeof err === "object" && err !== null && "name" in err ? String(err.name) : "";
}

function micError(err: unknown): Error {
  switch (errorName(err)) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return new Error("麦克风权限被拒绝，请在浏览器设置中允许后重试。");
    case "NotFoundError":
    case "DevicesNotFoundError":
      return new Error("未找到可用的麦克风，请检查设备连接。");
    case "NotReadableError":
    case "TrackStartError":
      return new Error("麦克风被其他应用占用，请关闭后重试。");
    case "OverconstrainedError":
      return new Error("当前麦克风不满足录音要求。");
    case "SecurityError":
      return new Error("当前页面环境不安全，无法使用麦克风。");
    default:
      return new Error("无法启动麦克风，请检查权限与设备后重试。");
  }
}

function playError(err: unknown): Error {
  switch (errorName(err)) {
    case "NotAllowedError":
      return new Error("浏览器阻止了音频播放，请点击页面后重试。");
    case "NotSupportedError":
      return new Error("音频格式不受支持，无法播放。");
    case "AbortError":
      return abortError();
    default:
      return new Error("音频播放失败，请稍后重试。");
  }
}

function audioTracks(stream: MediaStream): MediaStreamTrack[] {
  return typeof stream.getAudioTracks === "function" ? stream.getAudioTracks() : stream.getTracks();
}

function stopStream(stream: MediaStream): void {
  const tracks = typeof stream.getTracks === "function" ? stream.getTracks() : audioTracks(stream);
  for (const track of tracks) {
    try {
      track.stop();
    } catch {
      /* ignore */
    }
  }
}

function hasLiveAudio(stream: MediaStream | null): stream is MediaStream {
  return Boolean(stream && audioTracks(stream).some((track) => track.readyState === "live"));
}

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  for (const mime of MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      /* ignore */
    }
  }
  return undefined;
}

export class ShadowMedia {
  private stream: MediaStream | null = null;
  private pendingPrepare: PrepareEntry | null = null;
  private recording: ActiveRecording | null = null;
  private activePlay: ActivePlay | null = null;
  private audio: HTMLAudioElement | null = null;
  private epoch = 0;

  /** 显式申请麦克风，并在等待原音阶段保持静音。 */
  prepare(): Promise<void> {
    if (hasLiveAudio(this.stream)) {
      this.setMicEnabled(false);
      return Promise.resolve();
    }
    if (this.pendingPrepare) return this.pendingPrepare.promise;
    if (this.stream) this.releaseStream();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return Promise.reject(new Error("当前浏览器不支持麦克风录音。"));
    }
    if (typeof MediaRecorder === "undefined") {
      return Promise.reject(new Error("当前浏览器不支持本地录音。"));
    }

    const epoch = this.epoch;
    let resolvePromise: () => void = () => {};
    let rejectPromise: (err: Error) => void = () => {};
    const promise = new Promise<void>((resolve, reject) => {
      resolvePromise = resolve;
      rejectPromise = reject;
    });
    const entry: PrepareEntry = { epoch, promise, reject: rejectPromise };
    this.pendingPrepare = entry;

    const onStream = (stream: MediaStream) => {
      if (this.pendingPrepare === entry) this.pendingPrepare = null;
      if (epoch !== this.epoch) {
        stopStream(stream);
        rejectPromise(abortError());
        return;
      }
      this.stream = stream;
      this.setMicEnabled(false);
      resolvePromise();
    };
    const onError = (err: unknown) => {
      if (this.pendingPrepare === entry) this.pendingPrepare = null;
      if (epoch !== this.epoch) {
        rejectPromise(abortError());
        return;
      }
      rejectPromise(micError(err));
    };

    try {
      const request = navigator.mediaDevices.getUserMedia({ audio: true });
      Promise.resolve(request).then(onStream, onError);
    } catch (err) {
      onError(err);
    }
    return promise;
  }

  /** 播放原声或本地录音，返回音频原始时长（秒）。 */
  play(source: string | Blob, rate = 1): Promise<number> {
    let objectUrl: string | null = null;
    let src = "";
    if (typeof source === "string") {
      src = source;
    } else if (source instanceof Blob) {
      if (!source.size) return Promise.reject(new Error("音频内容为空，无法播放。"));
      try {
        objectUrl = URL.createObjectURL(source);
        src = objectUrl;
      } catch {
        return Promise.reject(new Error("无法播放该音频。"));
      }
    }
    if (!src) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      return Promise.reject(new Error("缺少音频地址，无法播放。"));
    }

    this.stopPlayback(abortError());

    const speed = Number.isFinite(rate) && rate > 0 ? Math.min(4, Math.max(0.25, rate)) : 1;
    const audio = (this.audio ??= new Audio());

    return new Promise<number>((resolve, reject) => {
      let settled = false;
      let duration = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const clearTimer = () => {
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
      };
      const releaseUrl = () => {
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
      };
      const finish = (err?: Error, result?: number) => {
        if (settled) return;
        settled = true;
        clearTimer();
        audio.onended = null;
        audio.onloadedmetadata = null;
        audio.ondurationchange = null;
        audio.onerror = null;
        if (this.activePlay === active) this.activePlay = null;
        if (err) {
          try {
            audio.pause();
          } catch {
            /* ignore */
          }
        }
        releaseUrl();
        if (err) reject(err);
        else resolve(result ?? duration);
      };
      const armTimer = (ms: number) => {
        clearTimer();
        timer = setTimeout(() => {
          finish(new Error(duration > 0 ? "音频播放超时，请重试。" : "音频加载超时，请检查网络后重试。"));
        }, ms);
      };
      const readDuration = (): number => {
        const value = audio.duration;
        if (Number.isFinite(value) && value > 0) duration = value;
        return duration;
      };
      const onMeta = () => {
        const value = readDuration();
        if (value > 0) {
          const playMs = (value / speed) * 1000;
          armTimer(Math.min(MAX_PLAY_WATCHDOG_MS, Math.max(2000, playMs + 2500)));
        }
      };
      const onEnded = () => {
        finish(undefined, readDuration());
      };
      const onError = () => {
        finish(new Error("音频加载失败，请稍后重试。"));
      };
      const active: ActivePlay = {
        cancel: (err) => finish(err),
      };

      this.activePlay = active;
      audio.onended = onEnded;
      audio.onloadedmetadata = onMeta;
      audio.ondurationchange = onMeta;
      audio.onerror = onError;
      armTimer(LOAD_WATCHDOG_MS);

      try {
        audio.pause();
        bindElementVolume(audio, src);
        audio.playbackRate = speed;
        audio.preservesPitch = true;
        audio.src = src;
        audio.load();
      } catch {
        finish(new Error("音频播放失败，请稍后重试。"));
        return;
      }

      try {
        const started = audio.play();
        if (started && typeof started.then === "function") {
          started.then(
            () => {
              if (!settled) onMeta();
            },
            (err) => {
              if (!settled) finish(playError(err));
            },
          );
        }
      } catch (err) {
        finish(playError(err));
      }
    });
  }

  /** 在已准备的麦克风上本地限时录音；到时或 finish() 后返回录音。 */
  record(seconds: number): Promise<{ blob: Blob; duration: number }> {
    if (this.recording) return Promise.reject(new Error("正在录音中，请稍候。"));
    const stream = this.stream;
    if (!hasLiveAudio(stream)) {
      this.releaseStream();
      return Promise.reject(new Error("麦克风尚未准备好，请重新开始。"));
    }
    const requested = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) : 0;
    if (!requested) {
      this.releaseStream();
      return Promise.reject(new Error("录音时长设置无效，请重试。"));
    }
    if (typeof MediaRecorder === "undefined") {
      this.releaseStream();
      return Promise.reject(new Error("当前浏览器不支持本地录音。"));
    }

    const mime = pickMime();
    let recorder: MediaRecorder;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        this.releaseStream();
        return Promise.reject(new Error("无法启动录音，请检查浏览器的录音支持。"));
      }
    }

    return new Promise<{ blob: Blob; duration: number }>((resolve, reject) => {
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      const limitMs = requested * 1000;
      let settled = false;
      let stopRequested = false;
      let stopTimer: ReturnType<typeof setTimeout> | undefined;
      let watchdog: ReturnType<typeof setTimeout> | undefined;

      const active: ActiveRecording = {
        finish: () => requestStop(),
        cancel: (err) => fail(err),
      };

      const clearTimers = () => {
        if (stopTimer !== undefined) {
          clearTimeout(stopTimer);
          stopTimer = undefined;
        }
        if (watchdog !== undefined) {
          clearTimeout(watchdog);
          watchdog = undefined;
        }
      };
      const cleanup = () => {
        clearTimers();
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (this.recording === active) this.recording = null;
        this.releaseStream();
      };

      function requestStop(): void {
        if (settled || stopRequested) return;
        stopRequested = true;
        if (stopTimer !== undefined) {
          clearTimeout(stopTimer);
          stopTimer = undefined;
        }
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          fail(new Error("无法结束录音，请重试。"));
          return;
        }
        if (!settled) {
          watchdog = setTimeout(() => {
            fail(new Error("录音结束超时，请重试。"));
          }, STOP_WATCHDOG_MS);
        }
      }

      function fail(err: Error): void {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          /* ignore */
        }
        reject(err);
      }

      function succeed(): void {
        if (settled) return;
        settled = true;
        const elapsed = Math.max(0, Math.min(limitMs, Date.now() - startedAt));
        const type = recorder.mimeType || mime || chunks[0]?.type || "audio/webm";
        cleanup();
        if (!chunks.length) {
          reject(new Error("未录到声音，请检查麦克风后重试。"));
          return;
        }
        const blob = new Blob(chunks, { type });
        if (!blob.size) {
          reject(new Error("未录到声音，请检查麦克风后重试。"));
          return;
        }
        resolve({ blob, duration: Math.round(elapsed) / 1000 });
      }

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => succeed();
      recorder.onerror = () => fail(new Error("录音发生错误，请检查麦克风后重试。"));

      this.recording = active;
      this.setMicEnabled(true);
      try {
        recorder.start(250);
      } catch {
        fail(new Error("无法开始录音，请检查麦克风后重试。"));
        return;
      }
      if (!settled) stopTimer = setTimeout(requestStop, limitMs);
    });
  }

  /** 提前完成当前录音（保留已录内容）。 */
  finish(): void {
    this.recording?.finish();
  }

  /** 取消所有操作，释放麦克风并可重新 prepare。 */
  cancel(): void {
    this.epoch++;
    const pending = this.pendingPrepare;
    this.pendingPrepare = null;
    if (pending) pending.reject(abortError());

    const recording = this.recording;
    this.recording = null;
    if (recording) recording.cancel(abortError());

    this.stopPlayback(abortError());
    this.releaseStream();
  }

  private stopPlayback(err: Error): void {
    const active = this.activePlay;
    this.activePlay = null;
    if (active) active.cancel(err);
  }

  private releaseStream(): void {
    const stream = this.stream;
    this.stream = null;
    if (stream) stopStream(stream);
  }

  private setMicEnabled(enabled: boolean): void {
    const stream = this.stream;
    if (!stream) return;
    for (const track of audioTracks(stream)) {
      try {
        track.enabled = enabled;
      } catch {
        /* ignore */
      }
    }
  }
}
