// 今日 · 今日学习记录：紧凑展示本地当日真实写入的词汇作答、全站估算时长与打字记录。
import { Clock, Keyboard, Languages, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useCourseProgress } from "../course/progress";
import { useVocabState } from "../jvocab/store";
import { dayKey } from "../store/store";
import type { LangPref } from "./TodayHub";
import "../styles/daily-metrics.css";

/** 本地日期键，跨日或回到前台时刷新。 */
function useTodayKey(): string {
  const [key, setKey] = useState(() => dayKey());
  useEffect(() => {
    let timer = 0;
    const sync = () => setKey(dayKey());
    const schedule = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      timer = window.setTimeout(
        () => {
          sync();
          schedule();
        },
        Math.max(1000, next - now.getTime() + 500),
      );
    };
    schedule();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return key;
}

/** 全站估算学习时长：不足一分钟明确标注，小时/分钟保持紧凑。 */
function formatStudyTime(seconds: number): string {
  if (seconds < 60) return "不足 1 分钟";
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
}

export function DailyMetrics({ lang }: { lang: LangPref }) {
  const { progress } = useCourseProgress();
  const jp = useVocabState();
  const today = useTodayKey();
  const showEn = lang !== "ja";
  const showJa = lang !== "en";
  const items: ReactNode[] = [];

  // 英语词汇：revlog 记首次作答；days.r 混入听读/听写，不能当作答题数。
  if (showEn) {
    let answers = 0;
    for (const entry of progress.revlog ?? []) {
      if (dayKey(new Date(entry.at)) === today) answers += 1;
    }
    const fresh = progress.days[today]?.n ?? 0;
    if (answers > 0 || fresh > 0) {
      items.push(
        <li className="daily-metrics-chip" key="vocab-en">
          <Sparkles size={12} aria-hidden="true" />
          <span>
            {answers > 0
              ? `英语词汇 ${answers} 次作答${fresh > 0 ? ` · 新词 ${fresh}` : ""}`
              : `英语词汇 新词 ${fresh}`}
          </span>
        </li>,
      );
    }
  }

  // 日语词汇：词汇工具按本地日期写入的 history。
  if (showJa) {
    const day = jp.history[today];
    const answers = day?.reviews ?? 0;
    const fresh = day?.newWords ?? 0;
    if (answers > 0 || fresh > 0) {
      items.push(
        <li className="daily-metrics-chip" key="vocab-ja">
          <Languages size={12} aria-hidden="true" />
          <span>
            {answers > 0
              ? `日语词汇 ${answers} 次作答${fresh > 0 ? ` · 新词 ${fresh}` : ""}`
              : `日语词汇 新词 ${fresh}`}
          </span>
        </li>,
      );
    }
  }

  // 学习时长：进度按全站记录，不区分语言。
  const studySeconds = progress.days[today]?.t ?? 0;
  if (studySeconds > 0) {
    const duration = formatStudyTime(studySeconds);
    items.push(
      <li
        className="daily-metrics-chip"
        key="study-time"
        title="全站估算学习时长，不按语言区分"
        aria-label={`全站估算学习时长（不按语言）：${duration}`}
      >
        <Clock size={12} aria-hidden="true" />
        <span aria-hidden="true">全站估算时长 {duration}</span>
      </li>,
    );
  }

  let typing = 0;
  if (showEn) {
    for (const round of progress.typing ?? []) {
      if (dayKey(new Date(round.at)) === today) typing += 1;
    }
  }
  if (showJa) {
    for (const round of jp.practice.typing ?? []) {
      if (dayKey(new Date(round.at)) === today) typing += 1;
    }
  }
  if (typing > 0) {
    items.push(
      <li className="daily-metrics-chip" key="typing">
        <Keyboard size={12} aria-hidden="true" />
        <span>打字练习 {typing} 轮</span>
      </li>,
    );
  }

  return (
    <section className="daily-metrics" aria-label="今日学习记录">
      <span className="daily-metrics-label">今日记录</span>
      {items.length > 0 ? (
        <ul className="daily-metrics-list">{items}</ul>
      ) : (
        <p className="daily-metrics-empty">今天还没有学习记录。</p>
      )}
    </section>
  );
}
