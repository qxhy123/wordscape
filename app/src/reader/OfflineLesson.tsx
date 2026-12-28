// 精读更多菜单：按需把当前课打包为可离线双击打开的单文件 HTML。
import { Download, FileText, Headphones, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lessonLabel } from "../course/data";
import { Sheet } from "../ui/Sheet";
import { useReader } from "./context";
import {
  buildOfflineHtml,
  offlineFileName,
  OFFLINE_AUDIO_CONCURRENCY,
  OFFLINE_AUDIO_MAX_BYTES,
  OFFLINE_AUDIO_MAX_MB,
  planOfflineAudio,
  type OfflineAudioItem,
} from "./offlineDocument";
import "../styles/offline-lesson.css";

type Mode = "text" | "audio";
type Tone = "info" | "ok" | "warn" | "error";

interface ReadyPack {
  mode: Mode;
  blob: Blob;
  name: string;
}

interface AudioFetchResult {
  audio: Map<string, string>;
  failed: number;
  limitHit: boolean;
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchOfflineAudio(
  items: readonly OfflineAudioItem[],
  signal: AbortSignal,
  onProgress: (done: number) => void,
): Promise<AudioFetchResult> {
  const audio = new Map<string, string>();
  const REQUEST_TIMEOUT_MS = 20_000;
  let next = 0;
  let done = 0;
  let totalBytes = 0;
  let failed = 0;
  let limitHit = false;

  const worker = async () => {
    while (!signal.aborted && !limitHit) {
      const index = next++;
      if (index >= items.length) return;
      const item = items[index];
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener("abort", abort, { once: true });
      const timer = window.setTimeout(abort, REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(item.url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        if (contentType && contentType !== "application/octet-stream" && !/^audio\/[a-z0-9.+-]+$/.test(contentType)) {
          try {
            await response.body?.cancel();
          } catch {
            /* body 已不可取消时忽略 */
          }
          throw new Error(`Unsupported content type: ${contentType}`);
        }
        const length = Number(response.headers.get("content-length") || "");
        if (Number.isFinite(length) && length > 0 && totalBytes + length > OFFLINE_AUDIO_MAX_BYTES) {
          limitHit = true;
          try {
            await response.body?.cancel();
          } catch {
            /* body 已不可取消时忽略 */
          }
          break;
        }
        const raw = await response.blob();
        if (raw.size === 0) throw new Error("Empty audio response");
        if (totalBytes + raw.size > OFFLINE_AUDIO_MAX_BYTES) {
          limitHit = true;
          break;
        }
        totalBytes += raw.size;
        const mime = /^audio\/[a-z0-9.+-]+$/.test(raw.type) ? raw.type : "audio/mpeg";
        const base64 = bytesToBase64(new Uint8Array(await raw.arrayBuffer()));
        audio.set(item.id, `data:${mime};base64,${base64}`);
      } catch (error) {
        if (signal.aborted) throw error;
        failed++;
      } finally {
        window.clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      }
      done++;
      if (!signal.aborted) onProgress(done);
    }
  };

  const workers = Math.min(OFFLINE_AUDIO_CONCURRENCY, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  return { audio, failed, limitHit };
}

export function OfflineLesson() {
  const { book, index, lesson, lang } = useReader();
  const label = lessonLabel(lang, { number: lesson.number, lessonNumbers: lesson.lessonNumbers, label: lesson.label ?? undefined });
  const plan = useMemo(() => planOfflineAudio(index, lesson, lang), [index, lesson, lang]);
  const canAudio = plan.items.length > 0;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(canAudio ? "audio" : "text");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [status, setStatus] = useState<{ tone: Tone; text: string } | null>(null);
  const [ready, setReady] = useState<ReadyPack | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runId = useRef(0);

  useEffect(
    () => () => {
      runId.current++;
      abortRef.current?.abort();
      abortRef.current = null;
    },
    [],
  );

  const close = useCallback(() => {
    if (abortRef.current) {
      runId.current++;
      abortRef.current.abort();
      abortRef.current = null;
      setBusy(false);
      setProgress({ done: 0, total: 0 });
      setStatus(null);
    }
    setOpen(false);
  }, []);

  const cancel = () => {
    runId.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setProgress({ done: 0, total: 0 });
    setStatus({ tone: "info", text: "已取消，可重新开始。" });
  };

  const chooseMode = (nextMode: Mode) => {
    setMode(nextMode);
    setReady(null);
    setStatus(null);
  };

  const run = async () => {
    if (busy) return;
    if (ready && ready.mode === mode) {
      saveBlob(ready.blob, ready.name);
      setStatus({ tone: "ok", text: `已再次保存：${ready.name}` });
      return;
    }
    const id = ++runId.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setReady(null);
    setStatus(null);
    setProgress({ done: 0, total: 0 });

    const audioMode = mode === "audio";
    let audioData: Map<string, string> | undefined;
    let tone: Tone = "ok";
    let note = "";
    try {
      if (audioMode && plan.items.length) {
        setProgress({ done: 0, total: plan.items.length });
        const result = await fetchOfflineAudio(plan.items, controller.signal, (done) => {
          if (runId.current === id) setProgress({ done, total: plan.items.length });
        });
        if (runId.current !== id) return;
        if (result.limitHit || result.failed > 0) {
          tone = "warn";
          note = result.limitHit
            ? `音频超过大小上限（${OFFLINE_AUDIO_MAX_MB} MB），已改为纯文字版。`
            : `${result.failed} 句音频获取失败，已改为纯文字版。`;
        } else if (!result.audio.size) {
          tone = "warn";
          note = "音频获取失败，已改为纯文字版。";
        } else {
          audioData = result.audio;
          note =
            plan.missing > 0
              ? `已内嵌 ${result.audio.size} 句音频，另有 ${plan.missing} 句暂无音频。`
              : `已内嵌 ${result.audio.size} 句音频。`;
        }
      } else if (audioMode) {
        tone = "warn";
        note = "本课暂无可用音频，已保存纯文字版。";
      }

      const html = buildOfflineHtml({ bookTitle: book.title, label, lesson, lang, audio: audioData });
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const name = offlineFileName(book.title, label, lesson.title);
      saveBlob(blob, name);
      if (runId.current !== id) return;
      setReady({ mode, blob, name });
      setStatus({ tone, text: `${note ? `${note} ` : ""}已保存：${name}` });
    } catch (error) {
      if (runId.current !== id) return;
      if (isAbortError(error) || controller.signal.aborted) {
        setStatus({ tone: "info", text: "已取消，可重新开始。" });
      } else {
        setStatus({
          tone: "error",
          text: error instanceof Error && error.message ? `生成失败：${error.message}` : "生成失败，请重试。",
        });
      }
    } finally {
      if (runId.current === id) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  };

  return (
    <>
      <button
        type="button"
        className="chip chip-btn off-trigger"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Download size={14} aria-hidden="true" /> 下载离线课文
      </button>
      <Sheet open={open} onClose={close} label="下载离线课文" className="off-sheet">
        <header className="off-head">
          <h2 className="off-title">下载离线课文</h2>
          <p className="off-sub">
            {book.title} · {label} · <span lang={lang}>{lesson.title}</span>
          </p>
        </header>
        <div className="off-options" role="radiogroup" aria-labelledby="off-pack-label">
          <p className="off-label" id="off-pack-label">
            打包内容
          </p>
          <label className={`off-option${mode === "text" ? " is-on" : ""}`}>
            <input
              type="radio"
              name="offline-pack-mode"
              checked={mode === "text"}
              disabled={busy}
              onChange={() => chooseMode("text")}
            />
            <FileText size={18} aria-hidden="true" />
            <span className="off-option-body">
              <strong>纯文字</strong>
              <small>分段原文、中文译文与语法标签，体积小</small>
            </span>
          </label>
          <label className={`off-option${mode === "audio" ? " is-on" : ""}${canAudio ? "" : " is-disabled"}`}>
            <input
              type="radio"
              name="offline-pack-mode"
              checked={mode === "audio"}
              disabled={busy || !canAudio}
              onChange={() => chooseMode("audio")}
            />
            <Headphones size={18} aria-hidden="true" />
            <span className="off-option-body">
              <strong>含逐句音频</strong>
              <small>
                {canAudio
                  ? `内嵌本课 ${plan.items.length} 句朗读，总大小上限 ${OFFLINE_AUDIO_MAX_MB} MB`
                  : "本课暂无可用逐句音频"}
              </small>
            </span>
          </label>
        </div>
        {busy && progress.total > 0 && (
          <div className="off-progress">
            <div className="off-progress-head">
              <span>正在获取音频</span>
              <span>
                {progress.done} / {progress.total}
              </span>
            </div>
            <div
              className="off-bar"
              role="progressbar"
              aria-label="离线音频下载进度"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
            >
              <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          </div>
        )}
        {status && (
          <p className={`off-status off-${status.tone}`} role="status" aria-live="polite">
            {status.text}
          </p>
        )}
        <div className="off-actions">
          <button type="button" className="btn btn-ghost" onClick={busy ? cancel : close}>
            {busy ? "取消" : "关闭"}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run()}>
            {busy ? <LoaderCircle size={15} className="off-spin" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}
            {busy ? "正在生成…" : ready && ready.mode === mode ? "再次保存" : mode === "audio" ? "生成并保存" : "保存离线课文"}
          </button>
        </div>
        <p className="off-hint">生成单个 HTML 文件，断网后双击即可打开。只在你点击后读取本课音频；音频失败或超限会自动改为纯文字包并提示。</p>
      </Sheet>
    </>
  );
}
