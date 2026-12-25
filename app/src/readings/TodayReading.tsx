import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useAtlas } from "../atlas/context";
import { href } from "../lib/router";
import { dayKey } from "../store/store";
import { loadReadingArticle, loadReadingIndex, plainReadingText, readingCefrName, type ReadingItem } from "./data";
import { useReadingProgress } from "./store";
import "../styles/readings-today.css";

/** Same day-hash as the old site, so everyone sees the same article on a given day. */
function todayItem(items: ReadingItem[]): ReadingItem | null {
  if (!items.length) return null;
  let hash = 7;
  for (const ch of dayKey()) hash = (hash * 31 + ch.charCodeAt(0)) % 100003;
  return items[hash % items.length];
}

/** 今日阅读：从书房里按日期挑一篇短文，附首段节选。 */
export function TodayReading() {
  const atlas = useAtlas();
  const progress = useReadingProgress();
  const [item, setItem] = useState<ReadingItem | null>(null);
  const [excerpt, setExcerpt] = useState<{ en: string; zh: string } | null>(null);

  useEffect(() => {
    let alive = true;
    loadReadingIndex()
      .then((items) => {
        const pick = todayItem(items);
        if (!alive || !pick) return;
        setItem(pick);
        return loadReadingArticle(pick).then((a) => {
          if (alive && a.paras?.[0]) setExcerpt({ en: plainReadingText(a.paras[0]), zh: a.zh?.[0] ?? "" });
        });
      })
      .catch(() => {
        /* 书房数据不可用时不显示这张卡 */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!item) return null;
  const quiz = progress.quizzes[item.id];
  const state = quiz ? `最佳 ${quiz.best}/${quiz.total}` : progress.read[item.id] ? "待练习" : "未读";
  const link = href({ page: "tool", tool: "readings", rest: [item.id], params: {} });
  const topic = atlas.topics.find(([k]) => k === item.topic)?.[1] ?? item.topic;

  return (
    <section className="panel rd-today">
      <div className="rd-today-main">
        <div className="panel-head">
          <h3 className="eyebrow">今日阅读</h3>
          <span className="rd-today-state">{state}</span>
        </div>
        <a className="rd-today-title" href={link} lang="en">
          {item.title}
        </a>
        <p className="rd-today-zh">{item.titleZh}</p>
        <p className="rd-today-meta">
          <span>{topic}</span>
          <span>{readingCefrName(item.cefr)}</span>
          <span>{item.ids.length} 个重点词</span>
        </p>
        <div className="rd-today-foot">
          <span>NO. {String(item.index + 1).padStart(3, "0")}</span>
          <a className="btn btn-ghost" href={link}>
            开始阅读 <ArrowRight size={16} />
          </a>
        </div>
      </div>
      {excerpt ? (
        <div className="rd-today-excerpt">
          <p lang="en">{excerpt.en}</p>
          {excerpt.zh && <p className="rd-today-excerpt-zh">{excerpt.zh}</p>}
        </div>
      ) : (
        <p className="muted rd-today-excerpt">把词放回句子里，读一小段。</p>
      )}
    </section>
  );
}
