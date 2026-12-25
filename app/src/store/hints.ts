import { toast } from "../ui/Toast";

/** Same key as the old vocab site, so hints already seen there stay dismissed. */
const HINTS_KEY = "nce-vocab-hints-seen";

const HINTS = {
  today: "提示：新词先看导览卡，再在同一组里作答；答错最多重练两次。",
  atlas: "提示：⌘K 打开全局搜索，筛选条件会保留在这次浏览中。",
  read: "提示：中英逐段对照，读完一段可以切换翻译或做理解检查。",
  practice: "提示：收藏与错词会出现在练习的词源里。",
  me: "提示：设置与进度只保存在这台设备，可以在这里带走或导入备份。",
} as const;

export type HintKey = keyof typeof HINTS;

function seenHints(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HINTS_KEY) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Show a page's usage hint the first time it is opened on this device. */
export function hintOnce(key: HintKey): void {
  const seen = seenHints();
  if (seen.has(key)) return;
  seen.add(key);
  try {
    localStorage.setItem(HINTS_KEY, JSON.stringify([...seen].slice(-50)));
  } catch {
    /* 存储不可用时每次都会提示，不影响使用 */
  }
  toast(HINTS[key]);
}

/** 重置用量提示: every page shows its hint once more. */
export function resetHints() {
  try {
    localStorage.removeItem(HINTS_KEY);
  } catch {
    /* 忽略存储失败 */
  }
}
