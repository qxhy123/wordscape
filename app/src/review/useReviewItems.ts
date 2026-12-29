// 智能复习中心 · 汇总英语/日语词汇、收藏难句与听写记录，包含所有已有复习记录的项。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { LessonUnit } from "../atlas/types";
import { allBookmarks, useReaderState } from "../course/readerState";
import { levelOfId, loadLevel } from "../jvocab/data";
import { useVocabState } from "../jvocab/store";
import type { Level, VocabWord } from "../jvocab/types";
import { useStore } from "../store/store";
import { useDictations } from "./dictation";
import { useReviewHistory } from "./history";
import {
  buildHistoryIndex,
  dictationItems,
  englishWordItems,
  hasJapaneseReviewRecord,
  japaneseWordItems,
  sentenceItems,
} from "./itemSources";
import type { ReviewItem } from "./types";

export function useReviewItems(): { items: ReviewItem[]; loading: boolean; error: string; retry: () => void } {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const accent = useStore((s) => s.settings.accent);
  const jp = useVocabState();
  const reader = useReaderState();
  const dictations = useDictations();
  const history = useReviewHistory();

  const [nonce, setNonce] = useState(0);
  const [jpWords, setJpWords] = useState<Map<string, VocabWord>>(() => new Map());
  const [lessons, setLessons] = useState<Map<string, LessonUnit>>(() => new Map());
  const loadedLevels = useRef(new Set<string>());
  const loadedUnits = useRef(new Set<string>());

  const jpEntries = useMemo(
    () => Object.values(jp.cards).filter(hasJapaneseReviewRecord),
    [jp.cards],
  );
  const levelsKey = useMemo(() => {
    const set = new Set<Level>();
    for (const card of jpEntries) {
      const level = levelOfId(card.id);
      if (level) set.add(level);
    }
    return [...set].sort().join(",");
  }, [jpEntries]);
  const dictUnitsKey = useMemo(
    () => [...new Set(dictations.map((d) => d.unitId))].sort().join("|"),
    [dictations],
  );

  const [loading, setLoading] = useState(() => Boolean(levelsKey || dictUnitsKey));
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    const levels = levelsKey ? (levelsKey.split(",") as Level[]) : [];
    const units = dictUnitsKey ? dictUnitsKey.split("|").filter(Boolean) : [];
    const missingLevels = levels.filter((level) => !loadedLevels.current.has(level));
    const missingUnits = units.filter((unit) => !loadedUnits.current.has(unit) && !atlas.peekLesson(unit));
    if (!missingLevels.length && !missingUnits.length) {
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    const jobs: Promise<void>[] = [];
    if (missingLevels.length) {
      jobs.push(
        Promise.all(missingLevels.map((level) => loadLevel(level))).then((lists) => {
          if (!live) return;
          for (const level of missingLevels) loadedLevels.current.add(level);
          setJpWords((prev) => {
            const next = new Map(prev);
            for (const list of lists) for (const word of list) next.set(word.id, word);
            return next;
          });
        }),
      );
    }
    if (missingUnits.length) {
      jobs.push(
        Promise.all(
          missingUnits.map((unit) =>
            atlas.lesson(unit).then((lesson) => {
              if (!live) return;
              loadedUnits.current.add(unit);
              setLessons((prev) => {
                if (prev.get(unit) === lesson) return prev;
                const next = new Map(prev);
                next.set(unit, lesson);
                return next;
              });
            }),
          ),
        ).then(() => undefined),
      );
    }
    Promise.allSettled(jobs).then((settled) => {
      if (!live) return;
      setLoading(false);
      const failed = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (!failed) {
        setError("");
        return;
      }
      const reason: unknown = failed.reason;
      setError(reason instanceof Error ? reason.message : typeof reason === "string" && reason ? reason : "复习数据加载失败");
    });
    return () => {
      live = false;
    };
  }, [atlas, levelsKey, dictUnitsKey, nonce]);

  const items = useMemo<ReviewItem[]>(() => {
    const historyIndex = buildHistoryIndex(history);
    return [
      ...englishWordItems(atlas, progress, accent),
      ...japaneseWordItems(jpEntries, jpWords, historyIndex),
      ...sentenceItems(allBookmarks(reader), historyIndex),
      ...dictationItems(dictations, lessons, atlas),
    ];
  }, [accent, atlas, dictations, history, jpEntries, jpWords, lessons, progress, reader]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { items, loading, error, retry };
}
