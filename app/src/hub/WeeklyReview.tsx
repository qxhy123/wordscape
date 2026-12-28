// 我的 · 近 7 日学习周报与薄弱点：只依据本机真实记录，按本地自然日统计。
import { ArrowRight, CalendarCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import { useCourseProgress } from "../course/progress";
import { allBookmarks, isBookmarkDue } from "../course/readerState";
import { href } from "../lib/router";
import { dayKey } from "../store/store";
import "../styles/weekly-review.css";
import { completedLessons } from "./stats";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
/** 听写最高分仍低于该值才视为薄弱项（与课文听写 ≥80% 判对的约定一致）。 */
const LOW_DICTATION = 80;
const MAX_WEAK = 3;

interface WeekDay {
  key: string;
  label: string;
  dateLabel: string;
  en: number;
  ja: number;
  reviews: number;
  active: boolean;
  isToday: boolean;
}

interface WeakItem {
  key: string;
  tone: "mistake" | "dictation" | "sentence";
  tag: string;
  title: string;
  meta: string;
  cta: string;
  href: string;
}

export function WeeklyReview() {
  const atlas = useAtlas();
  const { progress, reader } = useCourseProgress();
  const [todayKey, setTodayKey] = useState(() => dayKey(new Date()));

  useEffect(() => {
    const syncDate = () => setTodayKey(dayKey(new Date()));
    syncDate();
    const timer = window.setInterval(syncDate, 60_000);
    window.addEventListener("focus", syncDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", syncDate);
    };
  }, []);

  const model = useMemo(() => {
    const now = new Date();
    const days: WeekDay[] = [];
    const inWindow = new Set<string>();
    for (let offset = 0; offset >= -6; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const key = dayKey(d);
      inWindow.add(key);
      days.push({
        key,
        label: offset === 0 ? "今天" : offset === -1 ? "昨天" : WEEKDAYS[d.getDay()],
        dateLabel: `${d.getMonth() + 1}/${d.getDate()}`,
        en: 0,
        ja: 0,
        reviews: 0,
        active: false,
        isToday: key === todayKey,
      });
    }

    // 课文完成：按 book + lessonId 去重，依据真实完成时间戳归到本地自然日。
    const enDone = new Map<string, number>();
    const jaDone = new Map<string, number>();
    for (const item of completedLessons(reader)) {
      const key = dayKey(new Date(item.at));
      if (!inWindow.has(key)) continue;
      const counts = item.lang === "en" ? enDone : jaDone;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    // 词汇复习：revlog 只记词光会话的首次作答；progress.days.r 还混入课文听读、听写等 +1，不能直接当复习数。
    const reviewCounts = new Map<string, number>();
    for (const entry of progress.revlog ?? []) {
      const key = dayKey(new Date(entry.at));
      if (inWindow.has(key)) reviewCounts.set(key, (reviewCounts.get(key) ?? 0) + 1);
    }

    // 活跃日：课文完成、词汇复习、学习记录、打字轮次、阅读器活动（难句复习 / 造句 / 听写）任一有记录。
    const active = new Set<string>();
    for (const [key, n] of enDone) if (n > 0) active.add(key);
    for (const [key, n] of jaDone) if (n > 0) active.add(key);
    for (const [key, n] of reviewCounts) if (n > 0) active.add(key);
    for (const [key, stat] of Object.entries(progress.days)) {
      if (inWindow.has(key) && stat && (stat.n > 0 || stat.r > 0 || stat.c > 0 || stat.t > 0)) active.add(key);
    }
    for (const round of progress.typing ?? []) {
      const key = dayKey(new Date(round.at));
      if (inWindow.has(key)) active.add(key);
    }
    for (const [key, buckets] of Object.entries(reader.activity ?? {})) {
      if (!inWindow.has(key) || !buckets) continue;
      if (Object.values(buckets).some((n) => typeof n === "number" && n > 0)) active.add(key);
    }

    let totalEn = 0;
    let totalJa = 0;
    let totalReviews = 0;
    let activeDays = 0;
    for (const day of days) {
      day.en = enDone.get(day.key) ?? 0;
      day.ja = jaDone.get(day.key) ?? 0;
      day.reviews = reviewCounts.get(day.key) ?? 0;
      day.active = active.has(day.key);
      totalEn += day.en;
      totalJa += day.ja;
      totalReviews += day.reviews;
      if (day.active) activeDays += 1;
    }

    // 薄弱点：只取真实记录，且只链接现有可直接复练的页面。
    const mistakeItems: WeakItem[] = [];
    const seenMistakes = new Set<string>();
    for (const id of progress.mistakes ?? []) {
      if (seenMistakes.has(id)) continue;
      seenMistakes.add(id);
      const ref = atlas.byId.get(id);
      if (!ref) continue;
      mistakeItems.push({
        key: `mistake-${id}`,
        tone: "mistake",
        tag: "错词",
        title: ref.word,
        meta: ref.zh ? `错词本 · ${ref.zh}` : "错词本 · 最近答错",
        cta: "查看单词",
        href: href({ page: "word", id }),
      });
      if (mistakeItems.length >= MAX_WEAK) break;
    }

    const dictationItems: WeakItem[] = [];
    const dictation = Object.entries(progress.lessons ?? {})
      .filter(([, lp]) => {
        const best = lp?.dictationBest;
        return typeof best === "number" && best < LOW_DICTATION;
      })
      .sort((a, b) => (a[1].dictationBest ?? 101) - (b[1].dictationBest ?? 101) || b[1].lastAt - a[1].lastAt);
    for (const [unitId, lp] of dictation) {
      const unit = atlas.unitsById.get(unitId);
      if (!unit) continue;
      const book = atlas.booksById.get(unit.book);
      dictationItems.push({
        key: `dictation-${unitId}`,
        tone: "dictation",
        tag: "听写",
        title: `${unit.lessonLabel} · ${unit.titleZh || unit.titleEn}`,
        meta: `听写最高 ${lp.dictationBest ?? 0}%${book ? ` · ${book.title}` : ""}`,
        cta: "重练听写",
        href: href({ page: "lesson", id: unitId, tab: "dictation" }),
      });
      if (dictationItems.length >= MAX_WEAK) break;
    }

    let dueEn = 0;
    let dueJa = 0;
    for (const bookmark of allBookmarks(reader)) {
      if (!isBookmarkDue(bookmark)) continue;
      if (bookmark.lang === "en") dueEn++;
      else dueJa++;
    }
    const sentenceItems: WeakItem[] = [];
    if (dueEn > 0) {
      sentenceItems.push({
        key: "bookmarks-en",
        tone: "sentence",
        tag: "难句",
        title: "英语到期难句",
        meta: `${dueEn} 句到期 · 来自精读收藏`,
        cta: "去复习",
        href: href({ page: "bookmarks", review: true, lang: "en" }),
      });
    }
    if (dueJa > 0) {
      sentenceItems.push({
        key: "bookmarks-ja",
        tone: "sentence",
        tag: "难句",
        title: "日语到期难句",
        meta: `${dueJa} 句到期 · 来自精读收藏`,
        cta: "去复习",
        href: href({ page: "bookmarks", review: true, lang: "ja" }),
      });
    }

    // 按错词 → 听写 → 到期难句轮流取，最多 3 项，避免单一类别挤满。
    const weak: WeakItem[] = [];
    const queues = [mistakeItems, dictationItems, sentenceItems];
    for (let round = 0; weak.length < MAX_WEAK; round++) {
      let added = false;
      for (const queue of queues) {
        const item = queue[round];
        if (!item) continue;
        weak.push(item);
        added = true;
        if (weak.length >= MAX_WEAK) break;
      }
      if (!added) break;
    }

    return {
      days,
      totalEn,
      totalJa,
      totalReviews,
      activeDays,
      hasActivity: activeDays > 0,
      weak,
    };
  }, [atlas, progress, reader, todayKey]);

  return (
    <section className="panel weekly-review" aria-labelledby="weekly-review-title">
      <div className="wr-head">
        <h3 className="eyebrow" id="weekly-review-title">
          <CalendarCheck size={14} aria-hidden="true" />
          近 7 日学习周报
        </h3>
        {model.hasActivity && (
          <ul className="wr-kpis" aria-label="近 7 日汇总">
            <li>
              <span>完成课文</span>
              <b>{model.totalEn + model.totalJa}</b>
              <small>
                课（英 {model.totalEn} · 日 {model.totalJa}）
              </small>
            </li>
            <li>
              <span>词汇复习</span>
              <b>{model.totalReviews}</b>
              <small>次</small>
            </li>
            <li>
              <span>活跃</span>
              <b>{model.activeDays}</b>
              <small>/ 7 天</small>
            </li>
          </ul>
        )}
      </div>

      {model.hasActivity ? (
        <>
          <div className="wr-scroll">
            <ol className="wr-days" aria-label="近 7 日每日学习记录">
              {model.days.map((day) => {
                const sr = `${day.key} ${day.label}：完成课文 英语 ${day.en} 课、日语 ${day.ja} 课；词汇复习 ${day.reviews} 次；${day.active ? "有学习活动" : "无学习活动"}`;
                return (
                  <li
                    key={day.key}
                    className={`wr-day${day.isToday ? " is-today" : ""}${day.active ? " is-active" : ""}`}
                  >
                    <span className="wr-sr">{sr}</span>
                    <div className="wr-day-head" aria-hidden="true">
                      <span className="wr-day-name">{day.label}</span>
                      <span className="wr-day-date">{day.dateLabel}</span>
                    </div>
                    <div className="wr-day-body" aria-hidden="true">
                      <span className="wr-day-line">
                        <span className="wr-k">完成课文</span>
                        <span className="wr-v">
                          英 <b>{day.en}</b> · 日 <b>{day.ja}</b>
                        </span>
                      </span>
                      <span className="wr-day-line">
                        <span className="wr-k">复习</span>
                        <b className="wr-v">{day.reviews}</b>
                      </span>
                    </div>
                    <span className="wr-dot" aria-hidden="true" />
                  </li>
                );
              })}
            </ol>
          </div>
          <p className="wr-note">按本地日历统计；完成课文按真实完成时间去重；复习只统计词光首次作答。</p>
        </>
      ) : (
        <div className="wr-empty">
          <p>过去 7 天还没有学习记录。从今天的一课或一组词汇开始，这里会按天记录你的节奏。</p>
          <div className="wr-empty-actions">
            <a className="wr-cta is-primary" href={href({ page: "today" })}>
              开始今日学习 <ArrowRight size={14} aria-hidden="true" />
            </a>
            <a className="wr-cta" href={href({ page: "books" })}>
              打开课文书架
            </a>
          </div>
        </div>
      )}

      <div className="wr-weak">
        <div className="wr-weak-head">
          <h4>建议复习</h4>
          <span>最多 3 项 · 听写低于 80% 推荐复练</span>
        </div>
        {model.weak.length ? (
          <ul className="wr-weak-list">
            {model.weak.map((item) => (
              <li key={item.key} className="wr-weak-item">
                <div className="wr-weak-main">
                  <span className={`wr-tag is-${item.tone}`}>{item.tag}</span>
                  <div className="wr-weak-text">
                    <strong>{item.title}</strong>
                    <small>{item.meta}</small>
                  </div>
                </div>
                <a className="wr-weak-cta" href={item.href}>
                  {item.cta} <ArrowRight size={13} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="wr-weak-empty">
            目前没有可确认的薄弱点。错词本、听写低分或到期难句有真实记录后，这里会给出对应复练入口。
          </p>
        )}
      </div>
    </section>
  );
}
