// 局域网本地同步客户端：移植自原 assets/sync.js。
// scripts/serve.mjs 提供 /api/sync（读写本机 user-data.json）与 /api/lan；服务未运行时静默不可用。
import { applySnapshot, collectSnapshot, SNAPSHOT_FORMAT } from "./legacy";

const META_KEY = "nce-sync-last-ts";
let lastSerialized = "";
let autoStarted = false;

const online = () => typeof location !== "undefined" && /^https?:$/.test(location.protocol);

async function getRemote(): Promise<{ updatedAt: number; data: Record<string, string> } | null> {
  if (!online()) return null;
  try {
    const res = await fetch("/api/sync", { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; updatedAt?: number; data?: Record<string, string> };
    return json?.ok ? { updatedAt: Number(json.updatedAt) || 0, data: json.data || {} } : null;
  } catch {
    return null;
  }
}

export const probeSyncService = async () => (await getRemote()) !== null;

/** 从本机 user-data.json 拉取并覆盖本地记录（通过全站快照导入，正在运行的页面同步刷新）。返回恢复的条数，null 为服务不可用。 */
export async function pullSync(): Promise<number | null> {
  const remote = await getRemote();
  if (!remote) return null;
  if (!Object.keys(remote.data).length) return 0;
  const { keys } = applySnapshot(JSON.stringify({ format: SNAPSHOT_FORMAT, data: remote.data }));
  localStorage.setItem(META_KEY, String(remote.updatedAt || Date.now()));
  lastSerialized = JSON.stringify(collectSnapshot().data);
  return keys;
}

/** 推送本地全部学习记录；force=false 时内容未变则跳过。 */
export async function pushSync(force = false): Promise<boolean> {
  if (!online()) return false;
  const { data, keyCount } = collectSnapshot();
  const serialized = JSON.stringify(data);
  if (!keyCount || (!force && serialized === lastSerialized)) return false;
  try {
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { ok?: boolean; updatedAt?: number };
    if (!json?.ok) return false;
    lastSerialized = serialized;
    localStorage.setItem(META_KEY, String(json.updatedAt || Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** 连接到本地同步服务后，切走页面或每 15 秒自动推送一次（与原站一致）。 */
export function startAutoSync() {
  if (autoStarted) return;
  autoStarted = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void pushSync();
  });
  window.addEventListener("pagehide", () => void pushSync());
  window.setInterval(() => void pushSync(), 15_000);
}

export async function fetchLanUrls(): Promise<string[]> {
  if (!online()) return [];
  try {
    const res = await fetch("/api/lan", { cache: "no-store" });
    if (!res.ok) return [];
    const json = (await res.json()) as { lan?: string[] };
    return Array.isArray(json?.lan) ? json.lan : [];
  } catch {
    return [];
  }
}

export function lastSyncLabel(): string {
  const ts = Number(localStorage.getItem(META_KEY) || 0);
  return ts ? new Date(ts).toLocaleString([], { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "尚未同步";
}
