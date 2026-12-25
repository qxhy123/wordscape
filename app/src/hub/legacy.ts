// 全站本地学习记录快照：覆盖旧版站点（nce-* / jp-*）与言洲 App（nce-atlas:* / wordscape:*）的全部 localStorage 键。
// 格式沿用原 home.js 的 nce-platform-snapshot-v1，旧备份文件可直接导入。
import { updateReaderState } from "../course/readerState";
import { flush, importBackup, store } from "../store/store";

const READER_KEY = "nce-reader-state-v1";
const APP_SETTINGS_KEY = "nce-atlas:settings";
const APP_PROGRESS_PREFIX = "nce-atlas:v1:";
export const SNAPSHOT_FORMAT = "nce-platform-snapshot-v1";
export const SNAPSHOT_PREFIXES = ["nce-", "jp-", "wordscape:"] as const;
/** 体积大且可再生的缓存 / 临时同步时间戳不进入备份。 */
export const SNAPSHOT_EXCLUDE: Record<string, true> = {
  "nce-ai-coach-v1": true,
  "nce-ai-coach-cache-v1": true,
  "nce-sync-last-ts": true,
  "nce-content-source-reloaded": true,
};

export interface PlatformSnapshot {
  format: typeof SNAPSHOT_FORMAT;
  exportedAt: string;
  keyCount: number;
  data: Record<string, string>;
}

export function isSnapshotKey(key: string): boolean {
  if (!key || SNAPSHOT_EXCLUDE[key]) return false;
  return SNAPSHOT_PREFIXES.some((p) => key.startsWith(p));
}

export function readLegacyJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export function collectSnapshot(): PlatformSnapshot {
  flush();
  const data: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !isSnapshotKey(key)) continue;
      const value = localStorage.getItem(key);
      if (typeof value === "string") data[key] = value;
    }
  } catch {
    // storage unavailable
  }
  return {
    format: SNAPSHOT_FORMAT,
    exportedAt: new Date().toISOString(),
    keyCount: Object.keys(data).length,
    data,
  };
}

/** 原站快照，或 App 自己导出的 nce-atlas v2 备份，都能识别。 */
export type BackupKind = "snapshot" | "app";

export function backupKindOf(text: string): BackupKind | null {
  try {
    const parsed = JSON.parse(text) as { format?: unknown; app?: unknown; version?: unknown };
    if (parsed?.format === SNAPSHOT_FORMAT && parsed && typeof parsed === "object") return "snapshot";
    if ((parsed?.app === "nce-atlas" || parsed?.app === "word-atlas") && parsed?.version === 2) return "app";
    return null;
  } catch {
    return null;
  }
}

export function importSnapshotText(text: string): number {
  const parsed = JSON.parse(text) as Partial<PlatformSnapshot>;
  if (!parsed || parsed.format !== SNAPSHOT_FORMAT || !parsed.data || typeof parsed.data !== "object") {
    throw new Error("不是有效的全站快照文件（缺少 nce-platform-snapshot-v1 标识）。");
  }
  const entries = Object.entries(parsed.data).filter(
    ([key, value]) => isSnapshotKey(key) && typeof value === "string",
  );
  if (!entries.length) throw new Error("快照中没有可恢复的学习记录。");
  for (const [key, value] of entries) {
    try {
      localStorage.setItem(key, value as string);
    } catch {
      throw new Error("浏览器拒绝写入本地存储（可能是隐私模式或空间已满）。");
    }
  }
  return entries.length;
}

/**
 * 导入全站快照，并让正在运行的言洲刷新：
 * App 词汇/课文进度经 importBackup 写入（同时落 IndexedDB，避免旧副本覆盖），阅读器状态经 updateReaderState 通知订阅者。
 */
export function applySnapshot(text: string): { keys: number; cards?: number } {
  const parsed = JSON.parse(text) as Partial<PlatformSnapshot>;
  const data = parsed?.data && typeof parsed.data === "object" ? parsed.data : {};
  const keys = importSnapshotText(text);

  const reader = data[READER_KEY];
  if (typeof reader === "string") {
    try {
      const next = JSON.parse(reader) as Record<string, unknown>;
      updateReaderState((s) => {
        for (const k of Object.keys(s)) delete s[k];
        Object.assign(s, next);
      });
    } catch {
      // malformed reader state: leave the raw key as imported
    }
  }

  const progressRaw = data[`${APP_PROGRESS_PREFIX}${store.get().progress.datasetId}`];
  if (typeof progressRaw !== "string") return { keys };
  const settingsRaw = data[APP_SETTINGS_KEY];
  const r = importBackup(
    JSON.stringify({
      app: "nce-atlas",
      version: 2,
      progress: JSON.parse(progressRaw),
      settings: typeof settingsRaw === "string" ? JSON.parse(settingsRaw) : store.get().settings,
    }),
  );
  if (!r.ok) throw new Error(r.error);
  return { keys, cards: r.cards };
}

export function snapshotSizeKb(snapshot = collectSnapshot()): number {
  return Math.max(1, Math.round(JSON.stringify(snapshot.data).length / 1024));
}

export function downloadSnapshot(snapshot = collectSnapshot()): number {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `wordscape-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return snapshot.keyCount;
}
