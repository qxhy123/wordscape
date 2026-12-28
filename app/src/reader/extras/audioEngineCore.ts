// 课文逐句听读引擎的状态、偏好与控制（播放循环见 audioEngine.ts）。
// 纯逻辑 + 订阅式快照，React 侧用 useSyncExternalStore 读取。
import type { CourseBook, CourseIndex, RawLesson, RawSentence } from "../../course/data";
import { sentenceText } from "../../course/data";
import { isLessonDone, readerState } from "../../course/readerState";
import {
  entryFor,
  initialStatus,
  lessonSentences,
  loadAudioPrefs,
  saveAudioPrefs,
  selectionFor,
  type AudioPrefs,
  type EntryResult,
  type Selection,
} from "./audioPrefs";

export type PlayMode = "sentence" | "lesson";
export type LoopMode = "off" | "sentence" | "lesson";
export type StatusState = "idle" | "playing" | "stopped" | "ended" | "error" | "unavailable" | "gap" | "loop";

export interface AudioSnapshot {
  prefs: AudioPrefs;
  sel: Selection;
  currentId: string | null;
  playingId: string | null;
  playing: boolean;
  mode: PlayMode;
  loop: LoopMode;
  loopSentenceId: string;
  canResume: boolean;
  nextId: string | null;
  status: string;
  statusState: StatusState;
  note: string;
}

interface Resume {
  position: number;
  mode: PlayMode;
  loop: LoopMode;
  offset: number;
}

export interface EngineHost {
  /** 当前朗读句变化（用于高亮 / 定位）。 */
  onSentence?: (id: string, playing: boolean, follow: boolean) => void;
  /** 电台续播：跳转到下一课并自动开播。 */
  onAdvance?: (lessonId: string) => void;
  /** 统一完成状态（含旧版课堂完成），由 React 传入；缺省时回退到阅读器状态。 */
  isLessonDone?: (lessonId: string) => boolean;
}

export const RADIO_KEY = "rd-radio-autostart";

export abstract class EngineCore {
  abstract begin(pos: number, mode: PlayMode, loop?: LoopMode, offset?: number): Promise<void>;
  readonly ja: boolean;
  readonly sentences: RawSentence[];
  protected audio = new Audio();
  protected gen = 0;
  protected finishers = new Set<(ok: boolean) => void>();
  protected resume: Resume | null = null;
  protected sleepEndAt = 0;
  protected subs = new Set<() => void>();
  protected snap: AudioSnapshot;
  protected current = -1;

  constructor(
    readonly book: CourseBook,
    readonly index: CourseIndex,
    readonly lesson: RawLesson,
    readonly host: EngineHost,
  ) {
    this.ja = book.lang === "ja";
    this.sentences = lessonSentences(lesson);
    this.audio.preload = "auto";
    const prefs = loadAudioPrefs();
    const sel = selectionFor(index, this.sentences, prefs.preferredStyle, this.ja);
    this.snap = {
      prefs,
      sel,
      currentId: null,
      playingId: null,
      playing: false,
      mode: "sentence",
      loop: "off",
      loopSentenceId: "",
      canResume: false,
      nextId: null,
      status: initialStatus(sel, this.ja),
      statusState: "idle",
      note: "",
    };
    this.snap.nextId = this.idAt(this.nextSpoken(0));
    if (prefs.sleepMinutes !== "0") this.sleepEndAt = Date.now() + Number(prefs.sleepMinutes) * 60000;
  }

  // ---- 订阅 ----
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  getSnapshot = () => this.snap;
  protected set(patch: Partial<AudioSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.subs.forEach((f) => f());
  }
  protected status(status: string, statusState: StatusState = "idle") {
    this.set({ status, statusState });
  }

  // ---- 查询 ----
  protected idAt(pos: number) {
    return pos >= 0 ? this.sentences[pos].id : null;
  }
  entry(sid: string): EntryResult {
    return entryFor(this.index, this.snap.sel.style, sid);
  }
  hasAudio = (sid: string) => this.entry(sid).ready;
  positionOf(sid: string) {
    return this.sentences.findIndex((s) => s.id === sid);
  }
  nextSpoken(start: number) {
    for (let i = Math.max(0, start); i < this.sentences.length; i++) if (this.entry(this.sentences[i].id).ready) return i;
    return -1;
  }
  prevSpoken(start: number) {
    for (let i = Math.min(start, this.sentences.length - 1); i >= 0; i--) if (this.entry(this.sentences[i].id).ready) return i;
    return -1;
  }
  sleepLeftMin() {
    return this.sleepEndAt ? Math.max(0, Math.ceil((this.sleepEndAt - Date.now()) / 60000)) : 0;
  }
  protected sleepExpired() {
    if (!this.sleepEndAt || Date.now() < this.sleepEndAt) return false;
    this.sleepEndAt = 0;
    this.setPrefs({ sleepMinutes: "0" }, false);
    return true;
  }

  // ---- 偏好 ----
  setPrefs(patch: Partial<AudioPrefs>, announce = true) {
    const prefs = { ...this.snap.prefs, ...patch };
    saveAudioPrefs(prefs);
    if ("sleepMinutes" in patch) this.sleepEndAt = prefs.sleepMinutes === "0" ? 0 : Date.now() + Number(prefs.sleepMinutes) * 60000;
    if ("speed" in patch) this.audio.playbackRate = Number(prefs.speed);
    if ("preferredStyle" in patch) {
      this.cancel();
      this.resume = null;
      const sel = selectionFor(this.index, this.sentences, prefs.preferredStyle, this.ja);
      this.current = -1;
      this.set({ prefs, sel, currentId: null, canResume: false, note: "" });
      this.set({ nextId: this.idAt(this.nextSpoken(0)) });
      if (announce) this.status(`已切换${sel.style === "natural" ? "自然美音" : "清晰美音"}。${initialStatus(sel, this.ja)}`, "stopped");
      return;
    }
    this.set({ prefs });
    if (!announce) return;
    const live: StatusState = this.snap.playing ? "playing" : "idle";
    if ("shadowGap" in patch)
      this.status(prefs.shadowGap ? "留白跟读已开启：每句播完自动按句长留白 1.25× 供你复述。" : "留白跟读已关闭。", live);
    else if ("autoFollow" in patch) this.status(prefs.autoFollow ? "已开启窗口自动跟随当前朗读句子。" : "已关闭窗口自动跟随。", live);
    else if ("sleepMinutes" in patch)
      this.status(prefs.sleepMinutes === "0" ? "已取消定时停止。" : `⏱ 已设定 ${prefs.sleepMinutes} 分钟后自动停止播放。`, live);
    else if ("autoAdvance" in patch)
      this.status(
        prefs.autoAdvance === "off" ? "电台续播已关闭：本课播完即停止。" : prefs.autoAdvance === "next" ? "📻 整课播完后自动续播下一课。" : "📻 整课播完后续播下一篇已完成课文。",
        live,
      );
  }

  // ---- 控制 ----
  protected cancel() {
    this.gen++;
    for (const f of [...this.finishers]) f(false);
    this.finishers.clear();
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.set({ playing: false, playingId: null, loop: "off", loopSentenceId: "" });
  }

  stop(message = "播放已停止。") {
    if (this.snap.playing && this.current >= 0) {
      const sid = this.sentences[this.current].id;
      this.resume = {
        position: this.current,
        mode: this.snap.mode,
        loop: this.snap.loop,
        offset: this.audio.dataset.sentenceId === sid ? Number(this.audio.currentTime) || 0 : 0,
      };
    }
    try {
      sessionStorage.removeItem(RADIO_KEY);
    } catch {
      // ignore
    }
    this.cancel();
    this.set({ mode: "sentence", canResume: Boolean(this.resume) });
    this.status(message, "stopped");
  }

  destroy() {
    this.cancel();
    this.subs.clear();
  }

  playLesson(loop: LoopMode = "off") {
    if (this.snap.sel.complete) void this.begin(this.nextSpoken(0), "lesson", loop);
  }
  playSentence(sid: string, loop: LoopMode = "off") {
    const pos = this.positionOf(sid);
    if (pos >= 0 && this.entry(sid).ready) void this.begin(pos, "sentence", loop);
  }
  /** 播放 / 暂停（空格、迷你播放器）。 */
  toggle() {
    if (this.snap.playing) return this.stop("已暂停播放。");
    if (this.resume) return this.continue();
    if (this.current >= 0) return void this.begin(this.current, "lesson");
    this.playLesson();
  }
  continue() {
    const r = this.resume;
    if (r) void this.begin(r.position, r.mode, r.loop, r.offset);
  }
  step(dir: 1 | -1) {
    const pos = dir > 0 ? this.nextSpoken(this.current >= 0 ? this.current + 1 : 0) : this.prevSpoken((this.current >= 0 ? this.current : 1) - 1);
    if (pos >= 0) {
      void this.begin(pos, this.snap.playing ? this.snap.mode : "sentence", this.snap.loop === "lesson" ? "lesson" : "off");
      return;
    }
    if (dir > 0 && this.snap.prefs.autoAdvance !== "off") {
      const next = this.nextRadioLesson();
      if (next) this.host.onAdvance?.(next);
    }
  }
  /** 工具栏“下一句 →”：保持当前模式与循环。 */
  next() {
    const pos = this.nextSpoken(this.current + 1);
    if (pos >= 0) void this.begin(pos, this.snap.mode, this.snap.loop);
  }
  replay() {
    const pos = this.current >= 0 ? this.current : this.nextSpoken(0);
    if (pos >= 0) void this.begin(pos, "sentence");
  }
  toggleSentenceLoop(sid?: string) {
    const id = sid ?? this.snap.currentId ?? this.idAt(this.nextSpoken(0));
    if (!id) return;
    if (this.snap.loop === "sentence" && this.snap.loopSentenceId === id) this.stop("单句无限循环已停止。");
    else this.playSentence(id, "sentence");
  }
  toggleLessonLoop() {
    if (this.snap.loop === "lesson") this.stop("整课无限循环已停止。");
    else this.playLesson("lesson");
  }

  nextRadioLesson(): string | null {
    const cat = this.index.catalog;
    const i = cat.findIndex((c) => c.id === this.lesson.id);
    if (i < 0) return null;
    const done = this.host.isLessonDone;
    for (const c of cat.slice(i + 1)) {
      if (this.snap.prefs.autoAdvance === "completed" && !(done ? done(c.id) : isLessonDone(readerState(), this.book, c.id))) continue;
      return c.id;
    }
    return null;
  }

  protected mark(pos: number, playing: boolean) {
    this.current = pos;
    const s = this.sentences[pos];
    this.set({ currentId: s.id, playingId: playing ? s.id : null, nextId: this.idAt(this.nextSpoken(pos + 1)) });
    this.host.onSentence?.(s.id, playing, this.snap.prefs.autoFollow);
    if ("mediaSession" in navigator && typeof MediaMetadata !== "undefined") {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: sentenceText(s), artist: `${this.lesson.id} · ${this.lesson.title}`, album: this.book.title });
      } catch {
        // ignore
      }
    }
  }

}
