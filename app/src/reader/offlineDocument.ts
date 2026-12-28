// 离线单课 HTML 包：纯字符串生成，不引用外部资源，不包含脚本。
import { contentUrl } from "../config";
import type { CourseIndex } from "../course/data";
import { entryFor, loadAudioPrefs, selectionFor } from "./extras/audioPrefs";
import type { ReaderLesson } from "./types";

export const OFFLINE_AUDIO_CONCURRENCY = 4;
export const OFFLINE_AUDIO_MAX_BYTES = 20 * 1024 * 1024;
export const OFFLINE_AUDIO_MAX_MB = Math.round(OFFLINE_AUDIO_MAX_BYTES / (1024 * 1024));

export interface OfflineAudioItem {
  id: string;
  url: string;
}

export interface OfflineAudioPlan {
  items: OfflineAudioItem[];
  missing: number;
  unspoken: number;
}

/** 根据当前课音频表与用户听读偏好，列出可内嵌的逐句录音。 */
export function planOfflineAudio(index: CourseIndex, lesson: ReaderLesson, lang: "en" | "ja"): OfflineAudioPlan {
  const sentences = lesson.paragraphs.flatMap((p) => p.sentences);
  const selection = selectionFor(index, sentences, loadAudioPrefs().preferredStyle, lang === "ja");
  const items: OfflineAudioItem[] = [];
  let missing = 0;
  let unspoken = 0;
  for (const sentence of sentences) {
    const text = lang === "ja" ? sentence.japanese : sentence.english;
    if (!text?.trim()) continue;
    const result = entryFor(index, selection.style, sentence.id);
    if (result.ready && result.entry?.path) items.push({ id: sentence.id, url: contentUrl(result.entry.path) });
    else if (result.unspoken) unspoken++;
    else missing++;
  }
  return { items, missing, unspoken };
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

export function offlineFileName(bookTitle: string, label: string, lessonTitle: string): string {
  const raw = [bookTitle, label, lessonTitle].filter(Boolean).join("-");
  const safe = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 96);
  return `离线课文-${safe || "lesson"}.html`;
}

export interface OfflineHtmlInput {
  bookTitle: string;
  label: string;
  lesson: ReaderLesson;
  lang: "en" | "ja";
  /** 句子 ID → data:audio/...;base64,…；为空则生成纯文字版。 */
  audio?: ReadonlyMap<string, string>;
}

export function buildOfflineHtml({ bookTitle, label, lesson, lang, audio }: OfflineHtmlInput): string {
  const sectionByParagraph = new Map<string, { id: string; title: string }>();
  for (const section of lesson.sections || []) {
    const title = section.title?.trim();
    if (!title) continue;
    const id = section.id || title;
    for (const pid of section.paragraph_ids || []) sectionByParagraph.set(pid, { id, title });
    for (const paragraph of lesson.paragraphs) {
      if (paragraph.sectionId && paragraph.sectionId === section.id) sectionByParagraph.set(paragraph.id, { id, title });
    }
  }
  const sectionById = new Map<string, { id: string; title: string }>();
  for (const section of lesson.sections || []) {
    const title = section.title?.trim();
    if (title) sectionById.set(section.id || title, { id: section.id || title, title });
  }

  let audioCount = 0;
  let lastSectionId = "";
  const blocks: string[] = [];

  for (const paragraph of lesson.paragraphs) {
    const section = paragraph.sectionId
      ? sectionById.get(paragraph.sectionId)
      : sectionByParagraph.get(paragraph.id);
    if (section && section.id !== lastSectionId) {
      blocks.push(`<h2 class="sec">${escapeHtml(section.title)}</h2>`);
      lastSectionId = section.id;
    } else if (!section) {
      lastSectionId = "";
    }

    const rows: string[] = [];
    if (paragraph.speaker?.trim()) {
      rows.push(`<p class="speaker">${escapeHtml(paragraph.speaker)}</p>`);
    }

    for (const sentence of paragraph.sentences || []) {
      const text = (lang === "ja" ? sentence.japanese : sentence.english) || "";
      if (!text.trim()) continue;
      const meaning = (sentence.meaning || "").trim();
      const tags = (sentence.grammarTags || []).map((t) => t.trim()).filter(Boolean);
      const data = sentence.id ? audio?.get(sentence.id) : undefined;
      const hasAudio = Boolean(data && data.startsWith("data:audio/"));
      if (hasAudio) audioCount++;
      const parts: string[] = [
        `<p class="orig" lang="${lang}">${escapeHtml(text)}</p>`,
      ];
      if (hasAudio) {
        parts.push(
          `<div class="audio"><audio controls preload="none" src="${escapeHtml(data!)}" aria-label="${escapeHtml(`${sentence.id} 朗读音频`)}"></audio></div>`,
        );
      }
      if (tags.length) {
        parts.push(`<ul class="tags" aria-label="语法标签">${tags.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>`);
      }
      if (meaning) {
        parts.push(`<details class="trans"><summary>中文译文</summary><p lang="zh-CN">${escapeHtml(meaning)}</p></details>`);
      }
      rows.push(`<div class="sent"${sentence.id ? ` id="${escapeHtml(sentence.id)}"` : ""}>${parts.join("")}</div>`);
    }

    if (!rows.length && paragraph.text?.trim()) {
      rows.push(`<div class="sent"><p class="orig" lang="${lang}">${escapeHtml(paragraph.text)}</p></div>`);
    }
    if (rows.length) blocks.push(`<article class="para">${rows.join("")}</article>`);
  }

  const hasAudio = audioCount > 0;
  const meta = [label, hasAudio ? `含逐句音频（${audioCount} 句）` : "纯文字版"]
    .filter(Boolean)
    .join(" · ");
  const pages = lesson.book_pages?.length ? ` · 书页 ${lesson.book_pages.join("、")}` : "";
  const hint = hasAudio
    ? "音频已内嵌，断网后仍可播放。点击「中文译文」可展开句意。"
    : "纯文字离线版，不含音频。点击「中文译文」可展开句意。";

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; media-src data:; img-src data:">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(lesson.title)} · ${escapeHtml(bookTitle)}</title>
<style>${OFFLINE_CSS}</style>
</head>
<body>
<main class="page">
<header class="head">
<p class="eyebrow">${escapeHtml(bookTitle)}</p>
<h1 class="title" lang="${lang}">${escapeHtml(lesson.title)}</h1>
<p class="meta">${escapeHtml(meta + pages)}</p>
<p class="hint">${escapeHtml(hint)}</p>
</header>
${blocks.join("\n")}
<footer>言洲 · 离线课文 · ${escapeHtml(lesson.id)}</footer>
</main>
</body>
</html>
`;
}

const OFFLINE_CSS = `
:root{
  color-scheme:light dark;
  --paper:#f6f1e7;--paper-2:#eee7d9;--card:#fffdf8;
  --ink:#1a2035;--ink-2:#434b65;--ink-3:#7a7d8a;
  --line:rgba(26,32,53,.1);--line-strong:rgba(26,32,53,.15);
  --terra:#c4573a;--terra-ink:#a8432a;--terra-soft:#f5ddd1;
  --serif:"Newsreader Variable","Songti SC","STSong","Noto Serif SC","Source Han Serif SC",Georgia,serif;
  --sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Segoe UI","Microsoft YaHei","Noto Sans SC",Roboto,sans-serif;
}
@media (prefers-color-scheme:dark){
  :root{
    color-scheme:dark;
    --paper:#0d1120;--paper-2:#151b2d;--card:#131a2b;
    --ink:#f2ebdd;--ink-2:#c8c1b3;--ink-3:#8d8c94;
    --line:rgba(242,235,221,.08);--line-strong:rgba(242,235,221,.14);
    --terra:#e57c5a;--terra-ink:#f29a7b;--terra-soft:rgba(229,124,90,.16);
  }
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.65 var(--sans)}
.page{max-width:820px;margin:0 auto;padding:clamp(20px,5vw,52px) clamp(14px,4vw,40px) 64px}
.head{padding-bottom:20px;margin-bottom:26px;border-bottom:1px solid var(--line-strong)}
.eyebrow{margin:0;color:var(--terra-ink);font-size:12px;font-weight:700;letter-spacing:.08em}
.title{margin:8px 0 10px;font:600 clamp(26px,5.5vw,40px)/1.22 var(--serif);letter-spacing:-.01em;overflow-wrap:anywhere}
.meta{margin:0;color:var(--ink-3);font-size:13px}
.hint{margin:10px 0 0;color:var(--ink-2);font-size:13px;line-height:1.55}
.sec{margin:30px 0 12px;color:var(--terra-ink);font:600 clamp(19px,3vw,23px)/1.35 var(--serif)}
.para{margin:0 0 16px;padding:14px clamp(12px,3vw,18px);background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgba(30,38,64,.05)}
.speaker{margin:0 0 10px;color:var(--terra-ink);font-size:13px;font-weight:600}
.sent+.sent{margin-top:14px;padding-top:14px;border-top:1px dashed var(--line-strong)}
.orig{margin:0;font:500 clamp(17px,2.8vw,20px)/1.75 var(--serif);overflow-wrap:anywhere}
.orig:lang(ja){letter-spacing:.01em}
.audio{margin:10px 0 0}
.audio audio{display:block;width:100%;max-width:520px;height:38px}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0;padding:0;list-style:none}
.tags li{padding:2px 9px;border-radius:999px;background:var(--paper-2);color:var(--ink-2);font-size:12px;line-height:1.6}
.trans{margin:10px 0 2px;border-radius:10px;background:var(--paper-2)}
.trans summary{cursor:pointer;padding:7px 12px;color:var(--terra-ink);font-size:13px;font-weight:600}
.trans summary::marker{color:var(--terra)}
.trans p{margin:0;padding:0 12px 10px;color:var(--ink);font-size:15px;line-height:1.7;overflow-wrap:anywhere}
footer{margin-top:28px;padding-top:14px;border-top:1px solid var(--line);color:var(--ink-3);font-size:12px}
.trans summary:focus-visible,.audio audio:focus-visible{outline:2px solid var(--terra);outline-offset:2px;border-radius:6px}
@media (max-width:520px){
  .para{border-radius:14px}
  .audio audio{height:40px}
}
@media print{
  body{background:#fff}
  .para{box-shadow:none;break-inside:avoid}
}
`;
