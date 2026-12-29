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
import { readPosition, savePosition } from "./listeningPosition";
import { getPlaylist } from "./playlist";

export type PlayMode = "sentence" | "lesson";
export type LoopMode = "off" | "sentence" | "lesson" | "range";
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
  range: { a: number; b: number } | null;
  canResume: boolean;
  resumeId: string | null;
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
  range: { a: number; b: number } | null;
}

// 跨课共用的睡眠定时截止时间：电台 / 播放列表续播到下一课时不重新计时。
let sleepDeadline = 0;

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
      range: null,
      canResume: false,
      resumeId: null,
      nextId: null,
      status: initialStatus(sel, this.ja),
      statusState: "idle",
      note: "",
    };
    const saved = readPosition(book.id, lesson.id);
    const savedPos = saved ? this.positionOf(saved.id) : -1;
    if (saved && savedPos >= 0) {
      const offset = Number(saved.offset);
      this.resume = {
        position: savedPos,
        mode: saved.mode === "lesson" ? "lesson" : "sentence",
        loop: "off",
        offset: Number.isFinite(offset) && offset > 0 ? offset : 0,
        range: null,
      };
      this.current = savedPos;
      this.snap.currentId = saved.id;
      this.snap.mode = this.resume.mode;
      this.snap.canResume = true;
      this.snap.resumeId = saved.id;
      this.snap.nextId = this.idAt(this.nextSpoken(savedPos + 1));
    } else {
      this.snap.nextId = this.idAt(this.nextSpoken(0));
    }
    if (prefs.sleepMinutes !== "0") {
      if (!sleepDeadline) sleepDeadline = Date.now() + Number(prefs.sleepMinutes) * 60000;
      this.sleepEndAt = sleepDeadline;
    } else {
      sleepDeadline = 0;
    }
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
    sleepDeadline = 0;
    this.setPrefs({ sleepMinutes: "0" }, false);
    return true;
  }
  protected entryDuration(sid: string) {
    const d = Number(this.entry(sid).entry?.duration);
    return Number.isFinite(d) && d > 0 ? d : 0;
  }
  protected durationOf(sid: string) {
    const a = this.audio;
    if (a.dataset.sentenceId === sid) {
      const d = Number(a.duration);
      if (Number.isFinite(d) && d > 0) return d;
    }
    return this.entryDuration(sid);
  }
  protected currentOffset() {
    const sid = this.current >= 0 ? this.sentences[this.current]?.id : null;
    if (!sid) return 0;
    const a = this.audio;
    if (a.dataset.sentenceId !== sid) return 0;
    const t = Number(a.currentTime);
    return Number.isFinite(t) && t > 0 ? t : 0;
  }
  /** 当前句已播秒数。 */
  time(): number {
    const sid = this.current >= 0 ? this.sentences[this.current]?.id : null;
    if (!sid) return this.resume ? this.resume.offset : 0;
    if (!this.snap.playing && this.resume && this.resume.position === this.current) return this.resume.offset;
    if (this.audio.dataset.sentenceId !== sid) return 0;
    const t = Number(this.audio.currentTime);
    if (!Number.isFinite(t) || t < 0) return 0;
    const d = this.durationOf(sid);
    return d > 0 ? Math.min(t, d) : t;
  }
  /** 当前句总秒数。 */
  duration(): number {
    const sid = this.current >= 0 ? this.sentences[this.current]?.id : null;
    return sid ? this.durationOf(sid) : 0;
  }
  /** 句内定位（秒）。 */
  seek(seconds: number): void {
    const pos = this.current >= 0 ? this.current : (this.resume?.position ?? -1);
    if (pos < 0 || pos >= this.sentences.length) return;
    const sid = this.sentences[pos].id;
    const raw = Number(seconds);
    let target = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    const total = this.durationOf(sid);
    if (total > 0) target = Math.min(target, total);
    const a = this.audio;
    if (a.dataset.sentenceId === sid) {
      try {
        const limit = Number(a.duration);
        a.currentTime = Number.isFinite(limit) && limit > 0 ? Math.min(target, limit) : target;
      } catch {
        // ignore
      }
    }
    if (this.resume && this.resume.position === pos) this.resume.offset = target;
    if (!this.snap.playing && (this.resume || this.snap.canResume)) {
      savePosition(this.book.id, this.lesson.id, { id: sid, offset: target, mode: this.resume?.mode ?? this.snap.mode });
    }
  }
  /**
   * 暂停时设置断点（如拖动整课进度条）：更新 resume、持久化、current 与快照。
   * 不启播、不触碰音频元素或其他音源，保留当前循环模式与 A-B 范围。
   */
  setPausedPosition(pos: number, offset = 0): boolean {
    if (this.snap.playing || !Number.isFinite(pos)) return false;
    const p = Math.max(0, Math.min(this.sentences.length - 1, Math.trunc(pos)));
    const s = this.sentences[p];
    if (!s) return false;
    const raw = Number(offset);
    let off = Number.isFinite(raw) && raw > 0 ? raw : 0;
    const total = this.entryDuration(s.id);
    if (total > 0) off = Math.min(off, total);
    const mode = this.resume?.mode ?? this.snap.mode;
    const loop = this.resume?.loop ?? this.snap.loop;
    const range = this.resume?.range ?? this.snap.range;
    this.current = p;
    this.resume = {
      position: p,
      mode,
      loop,
      offset: off,
      range: range ? { ...range } : null,
    };
    savePosition(this.book.id, this.lesson.id, { id: s.id, offset: off, mode });
    this.set({
      currentId: s.id,
      playingId: null,
      playing: false,
      mode,
      loop,
      loopSentenceId: loop === "sentence" ? s.id : this.snap.loopSentenceId,
      range: range ? { ...range } : null,
      canResume: true,
      resumeId: s.id,
      nextId: this.idAt(this.nextSpoken(p + 1)),
    });
    return true;
  }

  // ---- 断点 ----
  protected persistPosition(pos: number, offset = 0) {
    const s = this.sentences[pos];
    if (!s) return;
    const off = Number.isFinite(offset) && offset > 0 ? offset : 0;
    savePosition(this.book.id, this.lesson.id, { id: s.id, offset: off, mode: this.snap.mode });
  }
  protected clearPosition() {
    this.resume = null;
    savePosition(this.book.id, this.lesson.id, null);
  }
  protected captureResume() {
    if (this.current < 0 || this.current >= this.sentences.length) return;
    const s = this.sentences[this.current];
    const offset = this.currentOffset();
    this.resume = {
      position: this.current,
      mode: this.snap.mode,
      loop: this.snap.loop,
      offset,
      range: this.snap.range ? { ...this.snap.range } : null,
    };
    savePosition(this.book.id, this.lesson.id, { id: s.id, offset, mode: this.snap.mode });
  }

  // ---- 偏好 ----
  setPrefs(patch: Partial<AudioPrefs>, announce = true) {
    const prefs = { ...this.snap.prefs, ...patch };
    saveAudioPrefs(prefs);
    if ("sleepMinutes" in patch) {
      sleepDeadline = prefs.sleepMinutes === "0" ? 0 : Date.now() + Number(prefs.sleepMinutes) * 60000;
      this.sleepEndAt = sleepDeadline;
    }
    if ("speed" in patch) this.audio.playbackRate = Number(prefs.speed);
    if ("preferredStyle" in patch) {
      this.cancel();
      this.resume = null;
      const sel = selectionFor(this.index, this.sentences, prefs.preferredStyle, this.ja);
      this.current = -1;
      this.set({
        prefs,
        sel,
        currentId: null,
        canResume: false,
        resumeId: null,
        loop: "off",
        loopSentenceId: "",
        range: null,
        note: "",
      });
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
        prefs.autoAdvance === "off"
          ? "电台续播已关闭：本课播完即停止。"
          : prefs.autoAdvance === "next"
            ? "📻 整课播完后自动续播下一课。"
            : prefs.autoAdvance === "playlist"
              ? "📻 整课播完后按播放列表续播下一课。"
              : "📻 整课播完后续播下一篇已完成课文。",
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
    this.set({ playing: false, playingId: null });
  }

  /** 暂停并保留断点、循环与 A-B 范围。 */
  pause() {
    if (this.snap.playing && this.current >= 0) this.captureResume();
    if (!this.resume) {
      if (this.snap.playing) this.cancel();
      return;
    }
    this.cancel();
    this.set({
      mode: this.resume.mode,
      canResume: true,
      resumeId: this.sentences[this.resume.position].id,
    });
    this.status("已暂停播放。", "stopped");
  }

  /** 兼容旧 stop(message) 的暂停语义；停止时清除 A-B 范围。 */
  stop(message = "播放已停止。") {
    if (this.snap.playing && this.current >= 0) {
      const s = this.sentences[this.current];
      const offset = this.currentOffset();
      const loop: LoopMode = this.snap.loop === "range" ? "off" : this.snap.loop;
      this.resume = { position: this.current, mode: this.snap.mode, loop, offset, range: null };
      savePosition(this.book.id, this.lesson.id, { id: s.id, offset, mode: this.snap.mode });
    } else if (this.resume && (this.resume.loop === "range" || this.resume.range)) {
      this.resume = { ...this.resume, loop: this.resume.loop === "range" ? "off" : this.resume.loop, range: null };
    }
    try {
      sessionStorage.removeItem(RADIO_KEY);
    } catch {
      // ignore
    }
    this.cancel();
    this.set({
      mode: "sentence",
      canResume: Boolean(this.resume),
      resumeId: this.resume ? this.sentences[this.resume.position].id : null,
      loop: "off",
      loopSentenceId: "",
      range: null,
    });
    this.status(message, "stopped");
  }

  /** 完全停止并清除断点。 */
  resetPlayback() {
    this.cancel();
    this.clearPosition();
    this.current = -1;
    try {
      sessionStorage.removeItem(RADIO_KEY);
    } catch {
      // ignore
    }
    this.set({
      currentId: null,
      playingId: null,
      playing: false,
      mode: "sentence",
      loop: "off",
      loopSentenceId: "",
      range: null,
      canResume: false,
      resumeId: null,
      nextId: this.idAt(this.nextSpoken(0)),
      note: "",
    });
    this.status("播放已停止。", "stopped");
  }

  destroy() {
    if (this.snap.playing && this.current >= 0) {
      const s = this.sentences[this.current];
      savePosition(this.book.id, this.lesson.id, { id: s.id, offset: this.currentOffset(), mode: this.snap.mode });
    }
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
    if (this.snap.playing) return this.pause();
    if (this.resume) return this.continue();
    if (this.current >= 0) return void this.begin(this.current, "lesson");
    this.playLesson();
  }
  continue() {
    const r = this.resume;
    if (!r) return;
    if (r.position < 0 || r.position >= this.sentences.length) {
      this.resume = null;
      this.set({ canResume: false, resumeId: null });
      return;
    }
    let loop = r.loop;
    if (loop === "range") {
      const range = r.range ?? this.snap.range;
      if (range) this.set({ range: { ...range }, loop: "range", loopSentenceId: "" });
      else loop = "off";
    }
    void this.begin(r.position, r.mode, loop, r.offset);
  }
  playFrom(pos: number) {
    if (!this.sentences.length || !Number.isFinite(pos)) return;
    let p = Math.max(0, Math.min(this.sentences.length - 1, Math.trunc(pos)));
    if (!this.entry(this.sentences[p].id).ready) {
      const next = this.nextSpoken(p);
      p = next >= 0 ? next : this.prevSpoken(p);
      if (p < 0) return;
    }
    const range = this.snap.loop === "range" ? this.snap.range : null;
    if (range && p >= range.a && p <= range.b) void this.begin(p, "lesson", "range");
    else void this.begin(p, "lesson", this.snap.loop === "lesson" ? "lesson" : "off");
  }
  playRangeLoop(a: number, b: number) {
    const len = this.sentences.length;
    if (!len) return;
    const norm = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(len - 1, Math.trunc(v))) : 0);
    let lo = norm(a);
    let hi = norm(b);
    if (lo > hi) [lo, hi] = [hi, lo];
    const range = { a: lo, b: hi };
    let playable = false;
    for (let i = lo; i <= hi; i++) {
      if (this.entry(this.sentences[i].id).ready) {
        playable = true;
        break;
      }
    }
    if (!playable) {
      this.status("A-B 范围暂无可播放的朗读音频。", "unavailable");
      return;
    }
    this.set({ range, loop: "range", loopSentenceId: "" });
    void this.begin(lo, "lesson", "range");
  }
  clearRange() {
    const active = this.snap.loop === "range" || this.snap.range !== null;
    if (!active) return;
    if (this.resume) {
      this.resume = {
        ...this.resume,
        loop: this.resume.loop === "range" ? "off" : this.resume.loop,
        range: null,
      };
    }
    const loop: LoopMode = this.snap.loop === "range" ? "off" : this.snap.loop;
    this.set({ range: null, loop, loopSentenceId: loop === "sentence" ? this.snap.loopSentenceId : "" });
    if (this.snap.playing) this.status("A-B 范围循环已取消，继续顺序播放。", "playing");
  }
  protected rangeStep(from: number, dir: 1 | -1, range: { a: number; b: number }) {
    const a = Math.max(0, range.a);
    const b = Math.min(this.sentences.length - 1, range.b);
    if (a > b) return -1;
    const span = b - a + 1;
    const start = Math.max(a, Math.min(b, from));
    for (let n = 1; n <= span; n++) {
      const raw = start - a + dir * n;
      const i = a + (((raw % span) + span) % span);
      if (this.entry(this.sentences[i].id).ready) return i;
    }
    return -1;
  }
  step(dir: 1 | -1) {
    const range = this.snap.loop === "range" ? this.snap.range : null;
    if (range) {
      const target = this.rangeStep(this.current >= 0 ? this.current : (this.resume?.position ?? range.a), dir, range);
      if (target >= 0) void this.begin(target, "lesson", "range");
      return;
    }
    const pos = dir > 0 ? this.nextSpoken(this.current >= 0 ? this.current + 1 : 0) : this.prevSpoken((this.current >= 0 ? this.current : 1) - 1);
    if (pos >= 0) {
      void this.begin(pos, this.snap.playing ? this.snap.mode : "sentence", this.snap.loop === "lesson" ? "lesson" : "off");
      return;
    }
    if (dir > 0 && this.snap.prefs.autoAdvance !== "off") {
      const next = this.nextRadioLesson();
      if (next) this.advanceTo(next);
    }
  }
  /** 工具栏“下一句 →”：保持当前模式与循环。 */
  next() {
    const range = this.snap.loop === "range" ? this.snap.range : null;
    if (range) {
      const target = this.rangeStep(this.current >= 0 ? this.current : range.a, 1, range);
      if (target >= 0) void this.begin(target, "lesson", "range");
      return;
    }
    const pos = this.nextSpoken(this.current + 1);
    if (pos >= 0) void this.begin(pos, this.snap.mode, this.snap.loop);
  }
  replay() {
    const pos = this.current >= 0 ? this.current : this.nextSpoken(0);
    if (pos < 0) return;
    const range = this.snap.loop === "range" ? this.snap.range : null;
    if (range && pos >= range.a && pos <= range.b) {
      void this.begin(pos, "lesson", "range");
      return;
    }
    void this.begin(pos, "sentence");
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
    const mode = this.snap.prefs.autoAdvance;
    if (mode === "playlist") {
      const list = getPlaylist(this.book.id);
      const i = list.indexOf(this.lesson.id);
      if (i < 0) return null;
      const known = new Set(this.index.catalog.map((c) => c.id));
      for (let j = i + 1; j < list.length; j++) if (known.has(list[j])) return list[j];
      return null;
    }
    const cat = this.index.catalog;
    const i = cat.findIndex((c) => c.id === this.lesson.id);
    if (i < 0) return null;
    const done = this.host.isLessonDone;
    for (const c of cat.slice(i + 1)) {
      if (mode === "completed" && !(done ? done(c.id) : isLessonDone(readerState(), this.book, c.id))) continue;
      return c.id;
    }
    return null;
  }

  /** 同册跳转到指定课文并自动播放（沿用 RADIO_KEY 与 onAdvance）。 */
  advanceTo(lessonId: string) {
    if (!lessonId || !this.index.catalog.some((c) => c.id === lessonId)) return;
    if (this.snap.playing && this.current >= 0) {
      const s = this.sentences[this.current];
      savePosition(this.book.id, this.lesson.id, { id: s.id, offset: this.currentOffset(), mode: this.snap.mode });
    }
    this.cancel();
    this.resume = null;
    this.current = -1;
    this.set({
      playing: false,
      playingId: null,
      currentId: null,
      canResume: false,
      resumeId: null,
      loop: "off",
      loopSentenceId: "",
      range: null,
    });
    try {
      sessionStorage.setItem(RADIO_KEY, `${this.book.id}/${lessonId}`);
    } catch {
      // ignore
    }
    this.host.onAdvance?.(lessonId);
  }

  protected mark(pos: number, playing: boolean) {
    this.current = pos;
    const s = this.sentences[pos];
    const range = this.snap.loop === "range" ? this.snap.range : null;
    const nextPos = range ? this.rangeStep(pos, 1, range) : this.nextSpoken(pos + 1);
    this.set({ currentId: s.id, playingId: playing ? s.id : null, nextId: this.idAt(nextPos) });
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
