// 标准日本语 N5–N1 词汇（原 japanese/vocab/）：今日 · 图鉴 · 书房 · 练习 · 我的，以及词卡与学习会话。
//   #/jvocab                今日
//   #/jvocab/atlas?level=N3 图鉴（?q= 搜索；?lesson=beginner-1-L01 标日课文筛选；无子路径但带 q/lesson 时同样进入图鉴）
//   #/jvocab/w/<wordId>     词卡
//   #/jvocab/reading[/<id>] 书房
//   #/jvocab/practice       打字练习
//   #/jvocab/me             我的学习
//   #/jvocab/session        学习会话
import { BookOpen, CalendarCheck, Keyboard, LibraryBig, UserRound } from "lucide-react";
import { useEffect } from "react";
import type { Route } from "../../lib/router";
import { AtlasView } from "../../jvocab/AtlasView";
import { stopSpeech } from "../../jvocab/audio";
import { jvHref, LEVELS, loadImages, loadMeta } from "../../jvocab/data";
import { useAsync } from "../../jvocab/hooks";
import { MeView } from "../../jvocab/MeView";
import { QuizView } from "../../jvocab/QuizView";
import { ReadingView } from "../../jvocab/ReadingView";
import { TodayView } from "../../jvocab/TodayView";
import { TourHost } from "../../jvocab/Tour";
import { TypingView } from "../../jvocab/TypingView";
import type { Level } from "../../jvocab/types";
import { WordView } from "../../jvocab/WordView";
import "../../styles/jvocab.css";

type Section = "today" | "atlas" | "word" | "reading" | "practice" | "me" | "session";

const TABS: { id: Section; label: string; icon: typeof BookOpen }[] = [
  { id: "today", label: "今日", icon: CalendarCheck },
  { id: "atlas", label: "图鉴", icon: LibraryBig },
  { id: "reading", label: "书房", icon: BookOpen },
  { id: "practice", label: "练习", icon: Keyboard },
  { id: "me", label: "我的", icon: UserRound },
];
const TITLES: Record<Section, string> = {
  today: "今日",
  atlas: "词汇图鉴",
  word: "词条",
  reading: "书房",
  practice: "打字练习",
  me: "我的学习",
  session: "学习会话",
};

function sectionOf(rest: string[], params: Record<string, string>): Section {
  const head = rest[0] || "";
  if (head === "w" || head === "word") return "word";
  if (head === "atlas" || head === "level") return "atlas";
  if (head === "reading" || head === "practice" || head === "me" || head === "session") return head;
  return params.q || params.lesson ? "atlas" : "today";
}

export function JVocabPage({ route }: { route: Extract<Route, { page: "tool" }> }) {
  const { rest, params } = route;
  const section = sectionOf(rest, params);
  const meta = useAsync(() => loadMeta(), []);
  const images = useAsync(() => loadImages(), []);
  const rawLevel = (rest[0] === "level" ? rest[1] : params.level) || "";
  const level: Level | "ALL" | "" =
    rawLevel.toUpperCase() === "ALL" ? "ALL" : (LEVELS as string[]).includes(rawLevel.toUpperCase()) ? (rawLevel.toUpperCase() as Level) : "";

  useEffect(() => {
    document.title = `${TITLES[section]} · 标准日本语词汇`;
  }, [section]);
  useEffect(() => () => stopSpeech(), []);

  const activeTab: Section = section === "word" ? "atlas" : section === "session" ? "today" : section;

  let body: React.ReactNode;
  if (meta.error) body = <div className="jv-empty">{meta.error}</div>;
  else if (!meta.data) body = <div className="jv-loading">正在载入词库…</div>;
  else if (section === "today") body = <TodayView meta={meta.data} images={images.data} />;
  else if (section === "atlas")
    body = (
      <AtlasView
        meta={meta.data}
        images={images.data}
        initialQ={params.q || ""}
        initialLevel={level}
        lessonKey={params.lesson || ""}
      />
    );
  else if (section === "word") body = <WordView id={rest[1] || ""} images={images.data} />;
  else if (section === "reading") body = <ReadingView passageId={rest[1] || ""} />;
  else if (section === "practice") body = <TypingView />;
  else if (section === "me") body = <MeView meta={meta.data} />;
  else body = <QuizView images={images.data} />;

  return (
    <div className="page jv-page">
      {section !== "session" && (
        <nav className="jv-nav" aria-label="日语词汇">
          <a className="jv-brand" href={jvHref([])}>
            <b lang="ja">語彙</b>
            <span>标准日本语 · N5–N1</span>
          </a>
          <div className="segmented">
            {TABS.map(({ id, label, icon: Icon }) => (
              <a key={id} className={`jv-tab ${activeTab === id ? "is-on" : ""}`} href={jvHref(id === "today" ? [] : [id])}>
                <Icon size={15} /> {label}
              </a>
            ))}
          </div>
        </nav>
      )}
      {body}
      <TourHost />
    </div>
  );
}
