declare const __DATA_VER__: string | undefined;
export const DATA_VER = typeof __DATA_VER__ === "string" ? __DATA_VER__ : "";

export const APP_NAME = "言洲";
export const APP_EN = "Wordscape";
export const APP_TAGLINE = "一词一画，一课一程 · 新概念英语四册 × 标准日本语六册";
export const WORD_ATLAS_URL = "https://github.com/designfuchen/word-atlas";

const BASE = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");
const ASSET_BASE_STORAGE_KEY = "wordscape:asset-base";

/** Build-time optional external asset root (e.g. Cloudflare R2 public URL). */
export const ENV_ASSET_BASE = (import.meta.env.VITE_ASSET_BASE || "").trim().replace(/\/+$/, "");
const ENV_LESSON_AUDIO_BASE = (import.meta.env.VITE_LESSON_AUDIO_BASE || "").trim().replace(/\/+$/, "");
const ENV_SPOKEN_AUDIO_BASE = (import.meta.env.VITE_SPOKEN_AUDIO_BASE || "").trim().replace(/\/+$/, "");

export function normalizeAssetBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) return "";
  return trimmed;
}

/** User-configured runtime asset root stored in localStorage (overrides build env & local paths). */
export function getCustomAssetBaseUrl(): string {
  try {
    return normalizeAssetBaseUrl(localStorage.getItem(ASSET_BASE_STORAGE_KEY) || "");
  } catch {
    return "";
  }
}

export function setCustomAssetBaseUrl(url: string): string {
  const clean = normalizeAssetBaseUrl(url);
  try {
    if (clean) localStorage.setItem(ASSET_BASE_STORAGE_KEY, clean);
    else localStorage.removeItem(ASSET_BASE_STORAGE_KEY);
  } catch {
    // Ignore storage errors in private mode
  }
  return clean;
}

export function getActiveAssetBase(): string {
  return getCustomAssetBaseUrl() || ENV_ASSET_BASE;
}

/** Local static data directory (books.json, words.json, spoken.json) */
export const DATA_BASE = `${BASE}/data`;

const ENV_CONTENT_BASE = (import.meta.env.VITE_CONTENT_BASE || "").trim().replace(/\/+$/, "");

/** 仓库根目录（课程数据与录音的默认来源）；开发时由 vite.config.ts 在 /__site 下提供，线上由资源源 VITE_CONTENT_BASE 覆盖。 */
export const SITE_ROOT = import.meta.env.DEV ? "/__site" : BASE.replace(/\/app$/, "") || ".";

/**
 * 私有课程资源源：按仓库目录结构存放课文数据与逐句录音（scripts/sync-r2.sh 上传的 site/ 前缀）。
 * 优先读取学习总览里填写的地址（与原站点共用），其次是构建时的 VITE_CONTENT_BASE；都没有时用同源站点根目录。
 */
export function getContentBase(): string {
  try {
    const shared = normalizeAssetBaseUrl(localStorage.getItem("nce-content-source-v1") || "");
    if (shared) return shared;
  } catch {
    // ignore storage errors
  }
  return ENV_CONTENT_BASE || SITE_ROOT;
}

/** 课程数据（`.../lessons/b<册>.json`，1–4 新概念、5–10 标日）。 */
export function getLessonDataBase(): string {
  if (import.meta.env.DEV) return DATA_BASE;
  return `${getContentBase()}/app/public/data`;
}

/** 私有课程数据（scripts/build-app-course.mjs 生成，资源源上的 app/public/data/private/）。 */
export function privateDataUrl(rel: string): string {
  const url = `${getLessonDataBase()}/private/${rel.replace(/^\/+/, "")}`;
  return DATA_VER ? `${url}?v=${DATA_VER}` : url;
}

/** 逐句录音：line.audio 相对站点根目录。 */
export function contentUrl(rel: string): string {
  return `${getContentBase()}/${rel.replace(/^\/+/, "")}`;
}

/** Base URL for local/R2 per-sentence NCE lesson audio (`.../{accent}/{unitId}/{idx:03d}.mp3`). */
export function getLessonAudioBase(): string {
  const custom = getCustomAssetBaseUrl();
  if (custom) return `${custom}/audio`;
  if (ENV_LESSON_AUDIO_BASE) return ENV_LESSON_AUDIO_BASE;
  if (ENV_ASSET_BASE) return `${ENV_ASSET_BASE}/audio`;
  return `${BASE}/audio`;
}

/** Base URL for spoken drama audio (`.../spoken/...`). */
export function getSpokenAudioRoot(): string {
  const custom = getCustomAssetBaseUrl();
  if (custom) return custom;
  if (ENV_SPOKEN_AUDIO_BASE) return ENV_SPOKEN_AUDIO_BASE.replace(/\/audio$/, "");
  if (ENV_ASSET_BASE) return ENV_ASSET_BASE;
  return BASE;
}

/** Local static per-sentence lesson audio directory (kept for backward callers). */
export const LESSON_LOCAL_AUDIO_BASE = `${BASE}/audio`;

export function lessonSentenceAudioUrl(unitId: string, idx: number, accent: "uk" | "us" = "us"): string {
  const padded = String(idx).padStart(3, "0");
  return `${getLessonAudioBase()}/${accent}/${encodeURIComponent(unitId)}/${padded}.mp3`;
}

/**
 * Remote CDN bases for word-atlas illustrations & word audio (CORS * verified on jsDelivr).
 * Can be overridden with VITE_ATLAS_MEDIA_BASE for offline local packs.
 */
export const ATLAS_MEDIA_BASE = (
  import.meta.env.VITE_ATLAS_MEDIA_BASE ||
  "https://cdn.jsdelivr.net/gh/designfuchen/word-atlas@main/public/atlas"
).replace(/\/+$/, "");

/**
 * Remote CDN bases for NCE 1-4 lesson audio MP3s (jsDelivr primary, GitHub raw fallback).
 */
export const LESSON_AUDIO_BASES = [
  (import.meta.env.VITE_LESSON_AUDIO_BASE || "https://cdn.jsdelivr.net/gh/wychl/nce@main").replace(/\/+$/, ""),
  "https://raw.githubusercontent.com/wychl/nce/main",
];

export function encodeRepoPath(rel: string): string {
  return rel
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export function lessonAudioUrls(relPath: string): string[] {
  const clean = relPath.replace(/^\/+/, "");
  const encoded = encodeRepoPath(clean);
  return LESSON_AUDIO_BASES.map((base) => `${base}/${encoded}`);
}
