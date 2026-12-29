import { useEffect, useRef, useState } from "react";
import { stopAudio } from "../lib/audio";
import { pauseCourseAudio } from "../reader/extras/playback";
import { releaseMic, stopLabMedia } from "../reader/extras/recorder";
import { ShadowMedia } from "./media";
import { deleteTake, listTakes, saveTake, type Take } from "./storage";

export interface ShadowLine {
  sid: string;
  url: string;
  duration: number;
}

type Phase = "idle" | "preparing" | "native" | "gap" | "recording" | "mine" | "saving" | "done";
type PlayKind = "native" | "mine" | "compare";

const GAP_SECONDS = 0.8;
const COMPARE_GAP_MS = 380;
const MIN_RECORD = 3;
const MAX_RECORD = 60;

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

function errText(e: unknown, fallback: string) {
  const detail = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return detail ? `${fallback}：${detail}` : fallback;
}

/** 影子跟读状态机：原声 → 留白 → 自动录音 → 保存 → 连续下一句 / 停留对比。 */
export function useShadow(book: number, lesson: string, lines: ShadowLine[], initialSid?: string) {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState("");
  const [takes, setTakes] = useState<Take[]>([]);
  const [completed, setCompleted] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [continuous, setContinuousState] = useState(true);
  const [rate, setRateState] = useState(1);
  const [replaying, setReplaying] = useState(false);

  const mediaRef = useRef<ShadowMedia | null>(null);
  const tokenRef = useRef(0);
  const playTokenRef = useRef(0);
  const phaseRef = useRef<Phase>("idle");
  const indexRef = useRef(0);
  const linesRef = useRef(lines);
  const takesRef = useRef(takes);
  const rateRef = useRef(rate);
  const continuousRef = useRef(continuous);
  const deadlineRef = useRef<number | null>(null);
  const timerRef = useRef<{ id: number; resolve: () => void } | null>(null);
  const segStartRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const replaySidRef = useRef<string | null>(null);

  // 把最新 props/state 同步给异步流程读取。
  useEffect(() => {
    linesRef.current = lines;
    takesRef.current = takes;
    rateRef.current = rate;
    continuousRef.current = continuous;
  });

  const clearTimer = () => {
    const t = timerRef.current;
    if (!t) return;
    window.clearTimeout(t.id);
    timerRef.current = null;
    t.resolve();
  };

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const id = window.setTimeout(() => {
        timerRef.current = null;
        resolve();
      }, ms);
      timerRef.current = { id, resolve };
    });

  const setDeadline = (sec: number) => {
    if (sec > 0) {
      deadlineRef.current = performance.now() + sec * 1000;
      setRemaining(Math.ceil(sec));
    } else {
      deadlineRef.current = null;
      setRemaining(0);
    }
  };

  // 训练计时只累计 preparing/native/gap/recording/saving，停留与播放不计。
  const enter = (next: Phase) => {
    phaseRef.current = next;
    if (next === "preparing" || next === "native" || next === "gap" || next === "recording" || next === "saving") {
      if (segStartRef.current == null) segStartRef.current = performance.now();
    } else if (segStartRef.current != null) {
      elapsedRef.current += (performance.now() - segStartRef.current) / 1000;
      segStartRef.current = null;
      setElapsed(Math.floor(elapsedRef.current));
    }
    setPhase(next);
  };

  const clearReplay = () => {
    replaySidRef.current = null;
    setReplaying(false);
  };

  const cancelAll = () => {
    tokenRef.current++;
    playTokenRef.current++;
    clearTimer();
    deadlineRef.current = null;
    setRemaining(0);
    clearReplay();
    mediaRef.current?.cancel();
    enter(phaseRef.current === "done" ? "done" : "idle");
  };
  const cancelRef = useRef(cancelAll);
  cancelRef.current = cancelAll;

  // 倒计时与训练时长按 200ms 刷新，仅在与当前显示不同时触发渲染。
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = performance.now();
      const dl = deadlineRef.current;
      if (dl != null) setRemaining(Math.max(0, Math.ceil((dl - now) / 1000)));
      const start = segStartRef.current;
      if (start != null) setElapsed(Math.floor(elapsedRef.current + (now - start) / 1000));
    }, 200);
    return () => window.clearInterval(id);
  }, []);

  // 换册/换课：中止流程、清空本轮统计并载入本课已有录音。
  useEffect(() => {
    cancelRef.current();
    enter("idle");
    setCompleted([]);
    elapsedRef.current = 0;
    segStartRef.current = null;
    setElapsed(0);
    setError("");
    takesRef.current = [];
    setTakes([]);
    indexRef.current = 0;
    setIndex(0);
    let alive = true;
    listTakes(book, lesson)
      .then((list) => {
        if (!alive) return;
        takesRef.current = list;
        setTakes(list);
      })
      .catch(() => {
        if (alive) setError("读取本课录音失败。");
      });
    return () => {
      alive = false;
    };
  }, [book, lesson]);

  // 句子列表变化或地址栏指定 s 时定位初始句；不覆盖用户手动切句。
  const lineKey = lines.map((l) => l.sid).join("|");
  useEffect(() => {
    const list = linesRef.current;
    if (!list.length) {
      indexRef.current = 0;
      setIndex(0);
      return;
    }
    let i = clamp(indexRef.current, 0, list.length - 1);
    if (initialSid) {
      const k = list.findIndex((l) => l.sid === initialSid);
      if (k >= 0) i = k;
    }
    indexRef.current = i;
    setIndex(i);
  }, [book, lesson, initialSid, lineKey]);

  // 页面隐藏、pagehide 与卸载时立即取消当前操作并释放麦克风。
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) cancelRef.current();
    };
    const onPageHide = () => cancelRef.current();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      cancelRef.current();
      mediaRef.current?.cancel();
      mediaRef.current = null;
    };
  }, []);

  const runLoop = async (
    token: number,
    startIndex: number,
    snapshot: ShadowLine[],
    media: ShadowMedia,
    prep: Promise<void>,
    ctx: { book: number; lesson: string },
  ) => {
    try {
      await prep;
    } catch (e) {
      if (token !== tokenRef.current) return;
      setError(errText(e, "无法准备麦克风与音频"));
      media.cancel();
      setDeadline(0);
      enter("idle");
      return;
    }
    if (token !== tokenRef.current) return;

    let i = startIndex;
    for (;;) {
      if (token !== tokenRef.current) return;
      if (i >= snapshot.length) {
        setDeadline(0);
        enter("done");
        return;
      }
      const line = snapshot[i];
      indexRef.current = i;
      setIndex(i);
      const r = rateRef.current;

      // 原声
      enter("native");
      setDeadline(line.duration > 0 ? line.duration / r : 0);
      let actual = 0;
      try {
        if (line.url) actual = await media.play(line.url, r);
      } catch (e) {
        if (token !== tokenRef.current) return;
        setError(errText(e, "原声播放失败"));
        media.cancel();
        setDeadline(0);
        enter("idle");
        return;
      }
      if (token !== tokenRef.current) return;

      // 留白
      enter("gap");
      setDeadline(GAP_SECONDS);
      await wait(GAP_SECONDS * 1000);
      if (token !== tokenRef.current) return;

      // 录音：原声实际时长 / rate * 1.35 + 1 秒，夹在 3–60 秒。
      const base = actual > 0 ? actual : line.duration > 0 ? line.duration : 0;
      const seconds = clamp((base / r) * 1.35 + 1, MIN_RECORD, MAX_RECORD);
      enter("recording");
      setDeadline(seconds);
      let rec: { blob: Blob; duration: number };
      try {
        rec = await media.record(seconds);
      } catch (e) {
        if (token !== tokenRef.current) return;
        setError(errText(e, "录音失败"));
        media.cancel();
        setDeadline(0);
        enter("idle");
        return;
      }
      if (token !== tokenRef.current) return;
      setDeadline(0);

      // 保存：先放入本轮回听列表；保存失败仍算本句录成，保留回听与提示。
      enter("saving");
      const take: Take = { book: ctx.book, lesson: ctx.lesson, sid: line.sid, blob: rec.blob, duration: rec.duration, at: Date.now() };
      setTakes((prev) => [take, ...prev.filter((t) => t.sid !== line.sid)]);
      let saveFailed = false;
      try {
        await saveTake(take);
      } catch {
        saveFailed = true;
      }
      if (token !== tokenRef.current) return;
      if (saveFailed) setError("录音保存失败：本轮仍可回听，但关闭页面后不会保留。");
      setCompleted((prev) => (prev.includes(line.sid) ? prev : [...prev, line.sid]));

      if (i >= snapshot.length - 1) {
        enter("done");
        return;
      }
      if (continuousRef.current) {
        // record 结束会释放麦克风，连续下一句必须先重新准备。
        i++;
        enter("preparing");
        try {
          await media.prepare();
        } catch (e) {
          if (token !== tokenRef.current) return;
          setError(errText(e, "无法准备麦克风与音频"));
          media.cancel();
          setDeadline(0);
          enter("idle");
          return;
        }
        if (token !== tokenRef.current) return;
        continue;
      }
      enter("mine");
      return;
    }
  };

  const start = () => {
    const list = linesRef.current;
    if (!list.length) {
      setError("本课暂无可跟读句子。");
      return;
    }
    tokenRef.current++;
    const token = tokenRef.current;
    playTokenRef.current++;
    clearReplay();
    clearTimer();
    setError("");
    let i = indexRef.current;
    if (i < 0 || i >= list.length) i = 0;
    indexRef.current = i;
    setIndex(i);
    const media = mediaRef.current ?? (mediaRef.current = new ShadowMedia());
    media.cancel();
    pauseCourseAudio();
    stopAudio();
    stopLabMedia();
    releaseMic();
    enter("preparing");
    setDeadline(0);
    let prep: Promise<void>;
    try {
      prep = media.prepare();
    } catch (e) {
      prep = Promise.reject(e);
    }
    void runLoop(token, i, list, media, prep, { book, lesson }).catch((e) => {
      if (token !== tokenRef.current) return;
      setError(errText(e, "训练中断"));
      media.cancel();
      setDeadline(0);
      enter("idle");
    });
  };

  const stop = () => {
    const keepDone = phaseRef.current === "done";
    tokenRef.current++;
    playTokenRef.current++;
    clearReplay();
    clearTimer();
    setDeadline(0);
    mediaRef.current?.cancel();
    enter(keepDone ? "done" : "idle");
  };

  const finish = () => {
    if (phaseRef.current !== "recording") return;
    try {
      mediaRef.current?.finish();
    } catch (e) {
      setError(errText(e, "无法结束录音"));
      tokenRef.current++;
      clearTimer();
      setDeadline(0);
      mediaRef.current?.cancel();
      enter("idle");
    }
  };

  const select = (n: number) => {
    const list = linesRef.current;
    if (!list.length) return;
    const i = clamp(Math.trunc(n) || 0, 0, list.length - 1);
    tokenRef.current++;
    playTokenRef.current++;
    clearReplay();
    clearTimer();
    setDeadline(0);
    mediaRef.current?.cancel();
    enter("idle");
    indexRef.current = i;
    setIndex(i);
    setError("");
  };

  const play = (kind: PlayKind) => {
    const p = phaseRef.current;
    if (p === "preparing" || p === "native" || p === "gap" || p === "recording" || p === "saving") return;
    const line = linesRef.current[indexRef.current];
    if (!line) return;
    const token = ++playTokenRef.current;
    clearTimer();
    const media = mediaRef.current ?? (mediaRef.current = new ShadowMedia());
    media.cancel();
    pauseCourseAudio();
    stopAudio();
    stopLabMedia();
    releaseMic();
    const take = takesRef.current.find((t) => t.sid === line.sid);
    const guard = () => token === playTokenRef.current;
    replaySidRef.current = line.sid;
    setReplaying(true);
    const run = async () => {
      if (kind === "native") {
        if (!line.url) {
          setError("本句缺少原声音频。");
          return;
        }
        await media.play(line.url, rateRef.current);
        return;
      }
      if (!take) {
        setError("本句还没有录音。");
        return;
      }
      if (kind === "mine") {
        await media.play(take.blob, 1);
        return;
      }
      if (line.url) {
        await media.play(line.url, rateRef.current);
        if (!guard()) return;
        await wait(COMPARE_GAP_MS);
        if (!guard()) return;
      }
      await media.play(take.blob, 1);
    };
    void run()
      .then(() => {
        if (guard()) clearReplay();
      })
      .catch((e) => {
        if (!guard()) return;
        clearReplay();
        setError(errText(e, "播放失败"));
      });
  };

  const remove = (sid: string) => {
    if (replaySidRef.current === sid) {
      playTokenRef.current++;
      clearTimer();
      mediaRef.current?.cancel();
      clearReplay();
    }
    void deleteTake(book, lesson, sid)
      .then(() => setTakes((prev) => prev.filter((t) => t.sid !== sid)))
      .catch(() => setError("删除录音失败。"));
  };

  const reset = () => {
    tokenRef.current++;
    playTokenRef.current++;
    clearReplay();
    clearTimer();
    deadlineRef.current = null;
    setRemaining(0);
    mediaRef.current?.cancel();
    setCompleted([]);
    elapsedRef.current = 0;
    segStartRef.current = null;
    setElapsed(0);
    setError("");
    enter("idle");
  };

  const setContinuous = (v: boolean) => {
    continuousRef.current = v;
    setContinuousState(v);
  };

  const setRate = (v: number) => {
    if (!Number.isFinite(v)) return;
    const r = clamp(v, 0.5, 2);
    rateRef.current = r;
    setRateState(r);
  };

  return {
    index,
    phase,
    remaining,
    error,
    replaying,
    takes,
    completed,
    elapsed,
    continuous,
    setContinuous,
    rate,
    setRate,
    start,
    stop,
    finish,
    select,
    play,
    remove,
    reset,
  };
}
