// 课文逐句听读引擎（原 assets/sentence-audio.js、japanese/assets/sentence-audio.js 的播放逻辑）：
// 逐句播放、每句遍数、留白跟读、单句 / 整课 / A-B 范围循环、定时停止与电台 / 播放列表续播。
import { stopAudio as stopAppAudio } from "../../lib/audio";
import { bindElementVolume } from "../../lib/audioVolume";
import { sourceLabel, type EntryResult } from "./audioPrefs";
import { EngineCore, type LoopMode, type PlayMode } from "./audioEngineCore";

export { RADIO_KEY, type AudioSnapshot, type LoopMode, type PlayMode } from "./audioEngineCore";

export class SentenceAudioEngine extends EngineCore {
  private wait(ms: number, token: number, label?: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (token !== this.gen) return resolve(false);
      const endAt = Date.now() + ms;
      const tick = () => {
        if (token !== this.gen) return finish(false);
        if (label) this.status(`${label}（剩余 ${(Math.max(0, endAt - Date.now()) / 1000).toFixed(1)}s）`, "gap");
      };
      const interval = label ? window.setInterval(tick, 200) : 0;
      const timer = window.setTimeout(() => finish(true), ms);
      const finish = (ok: boolean) => {
        clearTimeout(timer);
        clearInterval(interval);
        this.finishers.delete(finish);
        resolve(ok);
      };
      this.finishers.add(finish);
      tick();
    });
  }

  private playClip(pos: number, r: EntryResult, token: number, rep: number, count: number, offset: number): Promise<boolean> {
    const s = this.sentences[pos];
    const a = this.audio;
    return new Promise((resolve) => {
      if (token !== this.gen || !r.url || !r.entry) return resolve(false);
      let seek: (() => void) | null = null;
      const finish = (ok: boolean) => {
        a.removeEventListener("ended", ended);
        a.removeEventListener("error", failed);
        if (seek) {
          a.removeEventListener("loadedmetadata", seek);
          seek = null;
        }
        this.finishers.delete(finish);
        if (token === this.gen) this.set({ playingId: null });
        resolve(ok);
      };
      const ended = () => {
        if (token !== this.gen) return finish(false);
        finish(true);
      };
      const failed = () => {
        if (token === this.gen) {
          this.set({ playing: false });
          this.status(`${s.id} 未能播放。请重试，或在「我的 → 资源源」确认课程资源地址。`, "error");
        }
        finish(false);
      };
      this.finishers.add(finish);
      a.addEventListener("ended", ended);
      a.addEventListener("error", failed);
      bindElementVolume(a, r.url);
      a.src = r.url;
      a.playbackRate = Number(this.snap.prefs.speed);
      a.preservesPitch = true;
      a.dataset.sentenceId = s.id;
      if (offset > 0.05) {
        seek = () => {
          if (token !== this.gen) return;
          try {
            a.currentTime = Math.min(offset, Math.max(0, (a.duration || offset) - 0.05));
          } catch {
            // ignore
          }
        };
        a.addEventListener("loadedmetadata", seek, { once: true });
      }
      this.mark(pos, true);
      this.persistPosition(pos, offset);
      const notes = ((r.entry.notes as unknown[]) || [])
        .map((n) => (typeof n === "string" ? n : ((n as Record<string, string>)?.text ?? (n as Record<string, string>)?.explanation ?? (n as Record<string, string>)?.note ?? "")))
        .filter(Boolean);
      this.set({ note: notes.join(" ") });
      const cycle =
        this.snap.loop === "range"
          ? " · A-B 范围循环中"
          : this.snap.loop === "lesson"
            ? " · 整课无限循环中"
            : this.snap.loop === "sentence"
              ? " · 单句无限循环中"
              : "";
      this.status(
        `${this.lesson.id} · ${s.id} · 原文第 ${pos + 1}/${this.sentences.length} 句 · 第 ${rep}/${count} 遍 · ${sourceLabel(r.entry, this.ja)}${cycle}`,
        "playing",
      );
      a.play().catch(failed);
    });
  }

  private shadowMs(r: EntryResult) {
    const d = Number(r.entry?.duration);
    const base = d > 0 ? d : this.audio.duration > 0 ? this.audio.duration : 3.2;
    return Math.round(Math.min(15000, Math.max(2000, (base / Number(this.snap.prefs.speed)) * 1.25 * 1000)));
  }

  private async playRange(pos: number, mode: PlayMode, token: number, offset: number) {
    let pending = offset;
    for (let i = pos; i < this.sentences.length; i++) {
      if (token !== this.gen) return false;
      const range = this.snap.loop === "range" ? this.snap.range : null;
      if (range && i > range.b) break;
      if (range && i < range.a) {
        i = range.a - 1;
        continue;
      }
      const s = this.sentences[i];
      const r = this.entry(s.id);
      if (r.unspoken) continue;
      if (!r.ready) {
        this.set({ playing: false });
        this.status(`${s.id}：${r.reason}。连读已停止。`, "unavailable");
        return false;
      }
      if (this.sleepExpired()) {
        this.set({ playing: false });
        this.status("⏱ 定时时间已到，已自动停止播放。", "ended");
        return false;
      }
      const count = Number(this.snap.prefs.repetitions);
      for (let rep = 1; rep <= count; rep++) {
        const off = pending;
        pending = 0;
        if (!(await this.playClip(i, r, token, rep, count, off))) return false;
        if (this.sleepExpired()) {
          this.set({ playing: false });
          this.status("⏱ 定时时间已到，已自动停止播放。", "ended");
          return false;
        }
        if (this.snap.prefs.shadowGap) {
          const suffix = rep < count ? `请跟读，随后播第 ${rep + 1}/${count} 遍` : "请大声复述本句";
          if (!(await this.wait(this.shadowMs(r), token, `${s.id} · 🎤 留白跟读：${suffix}`))) return false;
        } else if (rep < count) {
          this.status(`${s.id} · 跟读时间，稍后播放第 ${rep + 1}/${count} 遍。`, "gap");
          if (!(await this.wait(1200, token))) return false;
        }
      }
      if (mode === "sentence") break;
      if (!this.snap.prefs.shadowGap && !(await this.wait(this.snap.sel.style === "natural" ? 150 : 350, token))) return false;
    }
    return token === this.gen;
  }

  async begin(pos: number, mode: PlayMode, loop: LoopMode = "off", offset = 0) {
    if (pos < 0 || pos >= this.sentences.length) return;
    stopAppAudio();
    this.cancel();
    this.resume = null;
    const token = this.gen;
    let range: { a: number; b: number } | null = null;
    let activeLoop = loop;
    if (loop === "range") {
      const r = this.snap.range;
      if (r && r.a >= 0 && r.b < this.sentences.length && r.a <= r.b) {
        range = { a: r.a, b: r.b };
        if (pos < range.a || pos > range.b) pos = range.a;
      } else {
        activeLoop = "off";
      }
    }
    this.set({
      mode,
      playing: true,
      canResume: false,
      resumeId: null,
      loop: activeLoop,
      loopSentenceId: activeLoop === "sentence" ? this.sentences[pos].id : "",
      range: activeLoop === "range" ? range : null,
    });
    let cycle = 0;
    let start = pos;
    for (;;) {
      cycle++;
      if (!(await this.playRange(start, mode, token, cycle === 1 ? offset : 0))) {
        if (token === this.gen) this.set({ playing: false, loop: "off", loopSentenceId: "", range: null });
        return;
      }
      const looping = mode === "lesson" ? activeLoop === "lesson" || activeLoop === "range" : activeLoop === "sentence";
      if (!looping) break;
      const liveLoop = this.snap.loop;
      if (liveLoop === "off" || (activeLoop === "range" && liveLoop !== "range")) break;
      this.status(
        activeLoop === "range" && range
          ? `A-B 范围无限循环（第 ${range.a + 1}–${range.b + 1} 句）· 第 ${cycle} 轮完成，即将重新开始。`
          : `${mode === "lesson" ? "整课" : "单句"}无限循环 · 第 ${cycle} 轮完成，即将重新开始。`,
        "loop",
      );
      if (!(await this.wait(400, token))) return;
      if (token !== this.gen) return;
      const nowLoop = this.snap.loop;
      if (nowLoop === "off" || (activeLoop === "range" && nowLoop !== "range")) break;
      if (activeLoop === "range") {
        const r = this.snap.range;
        if (!r) break;
        start = r.a;
      } else if (mode === "lesson") start = this.nextSpoken(0);
    }
    if (token !== this.gen) return;
    this.set({ playing: false, loop: "off", loopSentenceId: "", range: null });
    this.clearPosition();
    this.set({ canResume: false, resumeId: null });
    const sel = this.snap.sel;
    if (mode === "lesson" && this.snap.prefs.autoAdvance !== "off") {
      if (this.sleepExpired()) return this.status("⏱ 定时时间已到，已自动停止播放。", "ended");
      const next = this.nextRadioLesson();
      if (next) {
        const entry = this.index.catalog.find((c) => c.id === next);
        this.status(`📻 本课播完，即将自动续播：${next}. ${entry?.title ?? ""}…`, "loop");
        if (!(await this.wait(1400, token))) return;
        if (token !== this.gen) return;
        this.advanceTo(next);
        return;
      }
      return this.status(
        this.snap.prefs.autoAdvance === "playlist"
          ? `📻 播放列表已播完（共播放本课 ${sel.spoken} 句）。`
          : this.snap.prefs.autoAdvance === "completed"
            ? "📻 本册暂无其他已完成课文可续播（可先标记几课“已完成”或切回“顺序续播下一课”）。"
            : `📻 电台续播已到达本册最后一课（共播放本课 ${sel.spoken} 句）。`,
        "ended",
      );
    }
    this.status(
      mode === "lesson"
        ? `整课连读完成：按完整原文顺序播放了 ${sel.spoken} 句${sel.unspoken ? `，跳过 ${sel.unspoken} 处无台词表记` : ""}。`
        : `${this.snap.currentId} 播放完毕。可听下一句或再次跟读。`,
      "ended",
    );
  }
}
