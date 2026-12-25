import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "../styles/tour.css";

const STEPS: { title: string; nav: string; text: string }[] = [
  { title: "今日", nav: "#/", text: "每天的新词与到期复习都从这里开始：新词先看导览卡，再在同一组里作答；今日一词与今日阅读也在这里。" },
  { title: "课程", nav: "#/books", text: "新概念英语四册与标准日本语六册：逐句精读、整课工坊、造句与语法索引。" },
  { title: "口语", nav: "#/spoken", text: "《走遍美国》口语剧场：跟读、角色扮演与表达积累。" },
  { title: "词光", nav: "#/atlas", text: "按话题、CEFR 等级与学习状态筛选词条；⌘K 打开全局搜索。书房也在这里：离线短文库，中英逐段对照，读完可做理解检查。" },
  { title: "练习", nav: "#/practice", text: "用最近学习、错词或收藏做单词输入、例句输入与听写练习。" },
  { title: "我的", nav: "#/me", text: "调整每日新词、考试计划、学习路线与外观，带走或恢复本机进度。" },
];

function targets(nav: string) {
  const sel = nav === "#/" ? 'a[href="#/"]' : `a[href^="${nav}"]`;
  return document.querySelectorAll<HTMLElement>(`.topnav ${sel}, .tabbar ${sel}`);
}

/** 功能导览：逐个点亮主导航入口并说明用途。 */
export function FeatureTour({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const item = STEPS[step];
  const last = step === STEPS.length - 1;

  useEffect(() => {
    const nodes = targets(item.nav);
    nodes.forEach((n) => n.classList.add("is-tour-target"));
    return () => nodes.forEach((n) => n.classList.remove("is-tour-target"));
  }, [item.nav]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="tour" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tour-panel" role="dialog" aria-modal="true" aria-labelledby="tour-title">
        <p className="eyebrow">
          功能导览 {step + 1} / {STEPS.length}
        </p>
        <h2 id="tour-title">{item.title}</h2>
        <p>{item.text}</p>
        <div className="tour-actions">
          <button type="button" className="btn btn-primary" autoFocus onClick={() => (last ? onClose() : setStep(step + 1))}>
            {last ? "完成" : "下一步 →"}
          </button>
          {step > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>
              上一步
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            跳过
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
