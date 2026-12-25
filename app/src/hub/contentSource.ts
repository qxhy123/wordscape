// 资源源设置：沿用原站 assets/content-source.js 的 localStorage 键 nce-content-source-v1，
// 由 app/src/config.ts 的 getContentBase() 读取（课程 JSON、逐句录音与私有数据都走它）。
export const CONTENT_SOURCE_KEY = "nce-content-source-v1";

export function normalizeContentSource(raw: string): string {
  const clean = String(raw || "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^/\s]+/i.test(clean) ? clean : "";
}

export function getContentSource(): string {
  try {
    return normalizeContentSource(localStorage.getItem(CONTENT_SOURCE_KEY) || "");
  } catch {
    return "";
  }
}

export function setContentSource(url: string): string {
  const base = normalizeContentSource(url);
  try {
    if (base) localStorage.setItem(CONTENT_SOURCE_KEY, base);
    else localStorage.removeItem(CONTENT_SOURCE_KEY);
  } catch {
    // ignore storage errors
  }
  return base;
}

async function headOk(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store" });
    if (!res.ok) return false;
    const ct = res.headers.get("content-type") || "";
    return !ct.includes("text/html");
  } catch {
    return false;
  }
}

/** 探测资源源里是否能读到课程文件：优先新 App 的 app/public/data 路径，再回退旧站 /lessons 路径。 */
export async function probeContentSource(raw: string): Promise<boolean> {
  const base = normalizeContentSource(raw);
  if (!base) return false;
  const candidates = [
    `${base}/app/public/data/lessons/b3.json`,
    `${base}/data/lessons/b1.json`,
    `${base}/lessons/L01.js`,
  ];
  for (const url of candidates) {
    if (await headOk(url)) return true;
  }
  return false;
}
