// 标日“本课词汇 · N5–N1”（原 japanese/assets/lesson-vocab.js）：读取构建好的每课词表
// （app/public/data/jvocab/lessons/<book>-<lesson>.json），学习状态与日语词汇工具（localStorage 'nce-jp-vocab-v1'）共用。
import { useEffect, useState } from "react";
import { play } from "../../lib/audio";
import { href } from "../../lib/router";
import { audioUrl, loadLessonVocab } from "../../jvocab/data";
import { wordStatus } from "../../jvocab/srs";
import { useVocabState } from "../../jvocab/store";
import type { LessonVocab } from "../../jvocab/types";
import { useReadExtras } from "./context";
import { VocabPanel, type VocabChip, type VocabTab } from "./VocabPanel";

const LV_STYLE: Record<string, string> = { N1: "C2", N2: "C1", N3: "B2", N4: "B1", N5: "A2" };
const PAGE_LIMIT = 50;
const jvocab = (rest: string[], params: Record<string, string> = {}) => href({ page: "tool", tool: "jvocab", rest, params });

export function JpLessonVocab() {
  const { book, lesson } = useReadExtras();
  const store = useVocabState();
  const lessonKey = `${book.key}-${lesson.id}`;
  const [data, setData] = useState<LessonVocab | null>(null);
  const [error, setError] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(false);
    loadLessonVocab(lessonKey).then(
      (vocab) => live && setData(vocab),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, [lessonKey]);

  const fallback = (msg: string, note: string) => (
    <section className="rd-vocab rd-vocab-empty">
      <strong>本课词汇 · N5–N1</strong> <span className="rd-muted">{msg}</span>
      {note && <p className="rd-muted">{note}</p>}
      <a className="chip-btn" href={jvocab([])}>
        打开 N5–N1 词汇
      </a>
    </section>
  );
  if (error) return fallback("暂未生成", "本课词表暂未生成。");
  if (!data) return fallback("正在匹配…", "");
  if (!data.words.length) return fallback("暂未匹配到词条", "本课暂未匹配到 N5–N1 词条。");

  const chips: VocabChip[] = data.words.map((w) => {
    const st = wordStatus(store.cards[w.id]);
    return {
      id: w.id,
      word: w.w,
      lang: "ja",
      reading: w.r,
      zh: w.zh,
      level: w.lv,
      levelTone: LV_STYLE[w.lv] ?? "B2",
      core: Boolean(w.core),
      status: st === "mastered" ? "mastered" : st === "new" ? "new" : "learning",
      starred: Boolean(store.cards[w.id]?.saved),
      href: jvocab(["w", w.id]),
      canPlay: Boolean(w.a),
    };
  });
  const audioOf = new Map(data.words.map((w) => [w.id, w.a]));
  const core = chips.filter((c) => c.core);
  const mastered = chips.filter((c) => c.status === "mastered").length;
  const learning = chips.filter((c) => c.status === "learning").length;
  const unlearned = chips.filter((c) => c.status === "new");
  const tabs: VocabTab[] = [{ id: "all", label: `全部 ${chips.length}`, words: chips }];
  if (core.length && core.length < chips.length) tabs.push({ id: "core", label: `本课精讲 ${core.length}`, words: core });
  if (unlearned.length < chips.length) tabs.push({ id: "unlearned", label: `仅看未学 ${unlearned.length}`, words: unlearned });

  const onPlay = async (c: VocabChip) => {
    setPlaying(c.id);
    await play(audioUrl(audioOf.get(c.id)), c.word);
    setPlaying((p) => (p === c.id ? null : p));
  };
  return (
    <VocabPanel
      title="本课词汇 · N5–N1"
      summary={`共 ${chips.length} 词${core.length ? `（精讲 ${core.length}）` : ""}${mastered || learning ? ` · 已掌握 ${mastered}${learning ? ` / 学习中 ${learning}` : ""}` : ""}`}
      tabs={tabs}
      initialTab="all"
      limit={PAGE_LIMIT}
      onPlay={onPlay}
      playing={playing}
      actions={
        <>
          <a className="btn btn-terra rd-vocab-cta" href={jvocab(["atlas"], { lesson: lessonKey })}>
            去词库刷本课词 →
          </a>
          <a className="chip-btn" href={jvocab([])}>
            打开完整 N5–N1 词汇库
          </a>
        </>
      }
    />
  );
}
