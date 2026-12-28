// 精读原文排版：原文字号 / 行距 / 原文字体，按英语、日语分别存入 readerState，实时应用并在刷新后保留。
import { RotateCcw, Type } from "lucide-react";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { updateReaderState, useReaderState, type ReaderState } from "../course/readerState";
import { Sheet } from "../ui/Sheet";
import { useReader } from "./context";
import "../styles/reading-preferences.css";

type Lang = "en" | "ja";
type ReadingFont = "default" | "serif" | "sans";

interface ReadingPrefs {
  fontScale?: number;
  lineScale?: number;
  font?: ReadingFont;
}

const PREFS_KEY = "readingPrefs";
const FONT_SCALE_MIN = 0.85;
const FONT_SCALE_MAX = 1.3;
const LINE_SCALE_MIN = 0.85;
const LINE_SCALE_MAX = 1.35;
const STEP = 0.05;

const FONTS: [ReadingFont, string][] = [
  ["default", "默认"],
  ["serif", "衬线"],
  ["sans", "无衬线"],
];

const SAMPLE: Record<Lang, string> = {
  en: "The early bird catches the worm. Read each sentence aloud, then check your understanding.",
  ja: "今日はいい天気ですね。一文ずつ声に出して読んでみましょう。",
};

function storedPrefs(s: ReaderState): Partial<Record<Lang, ReadingPrefs>> {
  const raw = s[PREFS_KEY];
  return raw && typeof raw === "object" ? (raw as Partial<Record<Lang, ReadingPrefs>>) : {};
}

function readingPrefsFor(s: ReaderState, lang: Lang): Required<ReadingPrefs> {
  const raw = storedPrefs(s)[lang];
  const src = raw && typeof raw === "object" ? raw : {};
  const fs = typeof src.fontScale === "number" && Number.isFinite(src.fontScale) ? src.fontScale : 1;
  const ls = typeof src.lineScale === "number" && Number.isFinite(src.lineScale) ? src.lineScale : 1;
  return {
    fontScale: Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, fs)),
    lineScale: Math.min(LINE_SCALE_MAX, Math.max(LINE_SCALE_MIN, ls)),
    font: src.font === "serif" || src.font === "sans" ? src.font : "default",
  };
}

function patchPrefs(lang: Lang, key: keyof ReadingPrefs, value: number | ReadingFont) {
  updateReaderState((s) => {
    const all = storedPrefs(s);
    const next: ReadingPrefs = { ...(all[lang] ?? {}) };
    if (key === "font") {
      if (value === "default") delete next.font;
      else next.font = value as ReadingFont;
    } else if (value === 1) {
      delete next[key];
    } else {
      next[key] = value as number;
    }
    if (Object.keys(next).length) all[lang] = next;
    else delete all[lang];
    if (Object.keys(all).length) s[PREFS_KEY] = all;
    else delete s[PREFS_KEY];
  });
}

function resetPrefs(lang: Lang) {
  updateReaderState((s) => {
    const all = storedPrefs(s);
    delete all[lang];
    if (Object.keys(all).length) s[PREFS_KEY] = all;
    else delete s[PREFS_KEY];
  });
}

export function ReadingPreferences({ onOpen }: { onOpen?: () => void }) {
  const { lang } = useReader();
  const rs = useReaderState();
  const prefs = readingPrefsFor(rs, lang);
  const { fontScale, lineScale, font } = prefs;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // 偏好只写到精读页根节点，CSS 再限定到 .rd-original / .rd-text；默认值不写覆盖。
  useLayoutEffect(() => {
    const page = triggerRef.current?.closest<HTMLElement>(".rd-page");
    if (!page) return;
    if (fontScale !== 1) {
      page.dataset.rdSize = "";
      page.style.setProperty("--rd-font-scale", String(fontScale));
    } else {
      delete page.dataset.rdSize;
      page.style.removeProperty("--rd-font-scale");
    }
    if (lineScale !== 1) {
      page.dataset.rdLeading = "";
      page.style.setProperty("--rd-line-scale", String(lineScale));
    } else {
      delete page.dataset.rdLeading;
      page.style.removeProperty("--rd-line-scale");
    }
    if (font !== "default") page.dataset.rdFont = font;
    else delete page.dataset.rdFont;
    return () => {
      delete page.dataset.rdSize;
      delete page.dataset.rdLeading;
      delete page.dataset.rdFont;
      page.style.removeProperty("--rd-font-scale");
      page.style.removeProperty("--rd-line-scale");
    };
  }, [fontScale, lineScale, font]);

  const isDefault = fontScale === 1 && lineScale === 1 && font === "default";
  const previewStyle: CSSProperties = {
    fontSize: Math.round((lang === "ja" ? 19 : 20) * fontScale),
    lineHeight: 1.85 * lineScale,
    fontFamily: font === "sans" ? "var(--sans)" : "var(--serif)",
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="chip-btn"
        aria-haspopup="dialog"
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      >
        <Type size={14} /> 排版设置
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label="原文排版设置">
        <div className="rd-prefs">
          <header className="rd-prefs-head">
            <h2 className="rd-prefs-title">原文排版</h2>
            <p className="rd-prefs-sub">{lang === "ja" ? "日语原文" : "英语原文"} · 仅影响精读原文，按语言分别保存</p>
          </header>

          <div className="rd-prefs-preview" aria-label="排版预览">
            <span className="rd-prefs-tag">实时预览</span>
            <p lang={lang} style={previewStyle}>
              {SAMPLE[lang]}
            </p>
          </div>

          <div className="field">
            <div>
              <b>原文字号</b>
              <small>相对默认大小</small>
            </div>
            <div className="rd-prefs-range">
              <input
                type="range"
                min={FONT_SCALE_MIN}
                max={FONT_SCALE_MAX}
                step={STEP}
                value={fontScale}
                aria-label="原文字号"
                aria-valuetext={`${Math.round(fontScale * 100)}%`}
                onChange={(e) => patchPrefs(lang, "fontScale", Number(e.target.value))}
              />
              <b>{Math.round(fontScale * 100)}%</b>
            </div>
          </div>

          <div className="field">
            <div>
              <b>行距</b>
              <small>相对默认行距</small>
            </div>
            <div className="rd-prefs-range">
              <input
                type="range"
                min={LINE_SCALE_MIN}
                max={LINE_SCALE_MAX}
                step={STEP}
                value={lineScale}
                aria-label="行距"
                aria-valuetext={`${Math.round(lineScale * 100)}%`}
                onChange={(e) => patchPrefs(lang, "lineScale", Number(e.target.value))}
              />
              <b>{Math.round(lineScale * 100)}%</b>
            </div>
          </div>

          <div className="field">
            <div>
              <b>原文字体</b>
              <small>默认保留原样</small>
            </div>
            <div className="segmented" role="group" aria-label="原文字体">
              {FONTS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={font === value ? "is-on" : ""}
                  aria-pressed={font === value}
                  onClick={() => patchPrefs(lang, "font", value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="rd-prefs-foot">
            <button type="button" className="btn btn-ghost rd-prefs-reset" disabled={isDefault} onClick={() => resetPrefs(lang)}>
              <RotateCcw size={15} /> 重置为默认
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
