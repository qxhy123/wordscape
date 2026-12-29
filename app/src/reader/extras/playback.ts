// 课文听读的全局单活引擎管理器：
// - 同册同课复用同一实例，精读 / 课堂 / 独立听力页之间切换不断播；
// - 任一实例 begin 时接管 active 并暂停上一实例；
// - Provider 通过 retainEngine 托管生命周期，释放后仅回收闲置实例（兼容 StrictMode 双重挂载）；
// - 电台续播 onAdvance 在此统一处理 RADIO_KEY 清理、课程页同步跳转与异步自动开播。
import { useSyncExternalStore } from "react";
import { loadCourseLesson, type CourseBook, type CourseIndex, type RawLesson } from "../../course/data";
import { readerState } from "../../course/readerState";
import { currentLocation, go, type Route } from "../../lib/router";
import { store } from "../../store/store";
import { RADIO_KEY, SentenceAudioEngine, type LoopMode, type PlayMode } from "./audioEngine";
import type { EngineHost } from "./audioEngineCore";
import { loadAudioPrefs, type AudioPrefs } from "./audioPrefs";

const engines = new Map<string, CourseAudioEngine>();
const retains = new Map<SentenceAudioEngine, number>();
const cleanupTimers = new Map<SentenceAudioEngine, number>();
const disposed = new WeakSet<SentenceAudioEngine>();
const activeSubs = new Set<() => void>();
let active: CourseAudioEngine | null = null;
/** 每次新的续播 / 起播 / 重置递增，用于丢弃过期的异步续播结果。 */
let advanceSeq = 0;

const engineKey = (book: CourseBook, lessonId: string) => `${book.id}/${lessonId}`;

const subscribeActive = (cb: () => void) => {
  activeSubs.add(cb);
  return () => {
    activeSubs.delete(cb);
  };
};

function setActive(next: CourseAudioEngine | null) {
  const prev = active;
  if (prev === next) return;
  active = next;
  if (prev) maybeScheduleCleanup(prev);
  for (const cb of [...activeSubs]) cb();
}

function maybeScheduleCleanup(engine: SentenceAudioEngine) {
  if (disposed.has(engine) || (retains.get(engine) ?? 0) > 0 || active === engine || cleanupTimers.has(engine)) return;
  // 延后到下一拍：StrictMode 立即执行 setup → cleanup → setup，重新 retain 时取消回收。
  const timer = window.setTimeout(() => {
    cleanupTimers.delete(engine);
    if (disposed.has(engine) || (retains.get(engine) ?? 0) > 0 || active === engine) return;
    disposeEngine(engine);
  }, 0);
  cleanupTimers.set(engine, timer);
}

function disposeEngine(engine: SentenceAudioEngine) {
  if (engine instanceof CourseAudioEngine) {
    engine.destroy();
    return;
  }
  const timer = cleanupTimers.get(engine);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    cleanupTimers.delete(engine);
  }
  retains.delete(engine);
  disposed.add(engine);
  engine.destroy();
}

function forgetEngine(engine: CourseAudioEngine) {
  const key = engineKey(engine.book, engine.lesson.id);
  if (engines.get(key) === engine) engines.delete(key);
  const timer = cleanupTimers.get(engine);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    cleanupTimers.delete(engine);
  }
  retains.delete(engine);
  disposed.add(engine);
  if (active === engine) setActive(null);
}

function takeOver(engine: CourseAudioEngine) {
  const prev = active;
  if (prev === engine) return;
  if (prev) {
    if (prev.getSnapshot().playing) prev.pause();
    prev.interruptWait();
  }
  engine.syncPreferences(prev);
  setActive(engine);
}

/** 课堂路由（#/lesson/b3-01）的 id：按课程目录顺序对应 b<册>-<两位序号>。 */
function classroomId(index: CourseIndex, lessonId: string): string | null {
  const pos = index.catalog.findIndex((c) => c.id === lessonId);
  return pos < 0 ? null : `b${index.book.id}-${String(pos + 1).padStart(2, "0")}`;
}

function clearRadioKey() {
  try {
    sessionStorage.removeItem(RADIO_KEY);
  } catch {
    // sessionStorage 不可用时忽略
  }
}

interface RouteLike {
  page: string;
  book?: CourseBook["id"];
  lesson?: string;
  id?: string;
}

/** 只在当前正位于同一课的 read / listen / 课堂页时同步跳转到新课；其他页面后台续播。 */
function navigateSameCourse(from: CourseAudioEngine, nextLessonId: string) {
  const route: RouteLike = currentLocation().route;
  if ((route.page === "read" || route.page === "listen") && route.book === from.book.id && route.lesson === from.lesson.id) {
    go({ page: route.page, book: from.book.id, lesson: nextLessonId } as Route);
    return;
  }
  if (route.page === "lesson" && route.id === classroomId(from.index, from.lesson.id)) {
    const nextClassId = classroomId(from.index, nextLessonId);
    if (nextClassId) go({ page: "lesson", id: nextClassId });
  }
}

/** 统一完成状态的同步读取：课堂进度与阅读器完成表任一命中即算完成（含未知日期的 0）。 */
function lessonDone(book: CourseBook, index: CourseIndex, lessonId: string): boolean {
  const table = book.lang === "ja" ? "jpCompleted" : "nceCompleted";
  const raw = readerState()[table]?.[book.key]?.[lessonId];
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return true;
  const unitId = classroomId(index, lessonId);
  return Boolean(unitId && store.get().progress.lessons[unitId]?.status === "done");
}

function handleAdvance(from: CourseAudioEngine, nextLessonId: string) {
  // 管理器自行异步加载并开播，清掉引擎写入的旧标记，避免 Provider 再次自动起播。
  clearRadioKey();
  const token = ++advanceSeq;
  const index = from.index;
  navigateSameCourse(from, nextLessonId);
  void loadCourseLesson(from.book.id, nextLessonId).then(
    (course) => {
      if (token !== advanceSeq) return;
      advanceSeq++;
      getCourseEngine(index.book, index, course.lesson).playLesson();
    },
    () => {
      if (token !== advanceSeq || disposed.has(from)) return;
      advanceSeq++;
      from.showAdvanceError(nextLessonId);
    },
  );
}

class CourseAudioEngine extends SentenceAudioEngine {
  override begin(pos: number, mode: PlayMode, loop: LoopMode = "off", offset = 0): Promise<void> {
    if (pos < 0 || pos >= this.sentences.length) return Promise.resolve();
    // 用户或别的课手动起播，取消尚未完成的自动续播。
    advanceSeq++;
    takeOver(this);
    return super.begin(pos, mode, loop, offset);
  }

  override resetPlayback(): void {
    super.resetPlayback();
    advanceSeq++;
    if (active === this) setActive(null);
    maybeScheduleCleanup(this);
  }

  override destroy(): void {
    forgetEngine(this);
    super.destroy();
  }

  sleepEnd(): number {
    return this.sleepEndAt;
  }

  /** 中断非播放状态下的等待（如课末自动续播倒计时），保留断点；正常暂停不走这里。 */
  interruptWait(): void {
    if (this.snap.playing || this.finishers.size === 0) return;
    this.cancel();
    this.status("已取消自动续播。", "stopped");
  }

  /** 异步自动续播加载失败时在引擎状态区提示（调用方负责过期校验）。 */
  showAdvanceError(lessonId: string): void {
    this.status(`📻 自动续播 ${lessonId} 加载失败，请检查网络或课程资源地址后重试。`, "error");
  }

  /** 把其他实例可能已修改的偏好与共享睡眠定时对齐到当前实例。 */
  syncPreferences(prev: CourseAudioEngine | null): void {
    if (prev === this) return;
    const latest = loadAudioPrefs();
    const cur = this.snap.prefs;
    const patch: Partial<AudioPrefs> = {};
    if (cur.speed !== latest.speed) patch.speed = latest.speed;
    if (cur.repetitions !== latest.repetitions) patch.repetitions = latest.repetitions;
    if (cur.preferredStyle !== latest.preferredStyle) patch.preferredStyle = latest.preferredStyle;
    if (cur.shadowGap !== latest.shadowGap) patch.shadowGap = latest.shadowGap;
    if (cur.autoFollow !== latest.autoFollow) patch.autoFollow = latest.autoFollow;
    if (cur.autoAdvance !== latest.autoAdvance) patch.autoAdvance = latest.autoAdvance;
    const sleepChanged = cur.sleepMinutes !== latest.sleepMinutes;
    // 先同步快照里的睡眠偏好，避免 setPrefs 把旧值写回共享存储；截止时间随后单独对齐。
    if (sleepChanged) this.set({ prefs: { ...this.snap.prefs, sleepMinutes: latest.sleepMinutes } });
    if (Object.keys(patch).length) this.setPrefs(patch, false);
    if (sleepChanged) {
      if (latest.sleepMinutes === "0") {
        this.sleepEndAt = 0;
        this.setPrefs({ sleepMinutes: "0" }, false);
      } else if (prev && prev !== this && prev.sleepEnd() > Date.now()) {
        this.sleepEndAt = prev.sleepEnd();
      } else {
        this.setPrefs({ sleepMinutes: latest.sleepMinutes }, false);
      }
    } else if (prev && prev !== this) {
      this.sleepEndAt = prev.sleepEnd();
    }
  }
}

export function getCourseEngine(book: CourseBook, index: CourseIndex, lesson: RawLesson): SentenceAudioEngine {
  const key = engineKey(book, lesson.id);
  const hit = engines.get(key);
  if (hit) return hit;
  let engine!: CourseAudioEngine;
  const host: EngineHost = {
    onAdvance: (lessonId) => handleAdvance(engine, lessonId),
    isLessonDone: (lessonId) => lessonDone(book, index, lessonId),
  };
  engine = new CourseAudioEngine(book, index, lesson, host);
  engines.set(key, engine);
  return engine;
}

/** Provider 挂载时 retain，卸载时调用返回的释放函数；延后回收保证 StrictMode 安全。 */
export function retainEngine(engine: SentenceAudioEngine): () => void {
  const timer = cleanupTimers.get(engine);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    cleanupTimers.delete(engine);
  }
  retains.set(engine, (retains.get(engine) ?? 0) + 1);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const left = (retains.get(engine) ?? 1) - 1;
    if (left > 0) {
      retains.set(engine, left);
      return;
    }
    retains.delete(engine);
    maybeScheduleCleanup(engine);
  };
}

export function getActiveEngine(): SentenceAudioEngine | null {
  return active;
}

export function useActiveEngine(): SentenceAudioEngine | null {
  return useSyncExternalStore(subscribeActive, getActiveEngine, getActiveEngine);
}

/** 其他音频（口语 / 视频 / 课堂原声）起播前调用：暂停当前课文音频并取消待执行的自动续播。 */
export function pauseCourseAudio(): void {
  advanceSeq++;
  if (!active) return;
  if (active.getSnapshot().playing) active.pause();
  active.interruptWait();
}
