/* 日语工具页内导航：本页分区 + 其他日语工具。 */
import { href } from "../lib/router";

export type JpToolId = "kana" | "kanji" | "expressions";

const TOOLS: { id: JpToolId; label: string }[] = [
  { id: "kana", label: "五十音" },
  { id: "kanji", label: "课文汉字" },
  { id: "expressions", label: "常用表达分类" },
];

export function scrollToSection(id: string, focus = false) {
  const element = document.getElementById(id);
  if (!element) return;
  if (focus) element.focus({ preventScroll: true });
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
}

export function JpToolNav({ current, sections }: { current: JpToolId; sections: { id: string; label: string }[] }) {
  return (
    <nav className="jpt-nav" aria-label="页面导航">
      <div className="jpt-nav-sections">
        {sections.map((section) => (
          <button key={section.id} type="button" className="chip-btn" onClick={() => scrollToSection(section.id)}>
            {section.label}
          </button>
        ))}
      </div>
      <div className="jpt-nav-tools">
        {TOOLS.filter((tool) => tool.id !== current).map((tool) => (
          <a key={tool.id} className="chip-btn" href={href({ page: "tool", tool: tool.id, rest: [], params: {} })}>
            {tool.label}
          </a>
        ))}
        <a className="chip-btn" href={href({ page: "books", book: 5 })}>
          日语六册
        </a>
      </div>
    </nav>
  );
}
