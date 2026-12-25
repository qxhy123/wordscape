// 可选 BYOK / 本地 Ollama AI 批改助手（原 assets/ai-coach.js）：默认 100% 离线，仅在用户主动配置并点击批改时发起请求。
// API Key 独立保存在 localStorage['nce-ai-coach-v1']，不随全站快照导出。
import { Bot, Settings2 } from "lucide-react";
import { useState } from "react";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";

const KEY = "nce-ai-coach-v1";
const CACHE_KEY = "nce-ai-coach-cache-v1";
const DEFAULTS = { endpoint: "http://localhost:11434/v1/chat/completions", model: "qwen2.5:7b", apiKey: "" };
type Config = typeof DEFAULTS;
interface Cached {
  model: string;
  reply: string;
  at: number;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v && typeof v === "object" ? v : fallback;
  } catch {
    return fallback;
  }
}
function loadConfig(): Config {
  const raw = readJson<Partial<Config>>(KEY, {});
  return {
    endpoint: raw.endpoint?.trim() || DEFAULTS.endpoint,
    model: raw.model?.trim() || DEFAULTS.model,
    apiKey: raw.apiKey?.trim() ?? "",
  };
}
function writeCache(mutate: (c: Record<string, Cached>) => void) {
  const cache = readJson<Record<string, Cached>>(CACHE_KEY, {});
  mutate(cache);
  for (const old of Object.keys(cache).sort((a, b) => (cache[b]?.at || 0) - (cache[a]?.at || 0)).slice(40)) delete cache[old];
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

export interface AICoachProps {
  /** 缓存作用域：新概念为册号 "1".."4"，标日为册键 "beginner-1"…（与原站一致）。 */
  scope: string;
  /** 本次练习的唯一 id（如 `L01-production-2`），用于缓存点评。 */
  contextId: string;
  lang: "en" | "ja";
  /** 练习目标（标题 + 目标结构）。 */
  task: string;
  /** 参考材料（可选）。 */
  reference?: string;
  /** 点击批改时读取学习者习作。 */
  getText: () => string;
}

export function AICoach({ scope, contextId, lang, task, reference = "", getText }: AICoachProps) {
  const cacheKey = `${scope}|${contextId}`;
  const [reply, setReply] = useState<Cached | null>(() => readJson<Record<string, Cached>>(CACHE_KEY, {})[cacheKey] ?? null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [config, setConfig] = useState(false);

  const evaluate = async () => {
    const userText = getText().trim();
    setError("");
    if (!userText) return setError("请先写下你的内容再请求批改。");
    const cfg = loadConfig();
    setBusy(`正在调用 ${cfg.model} 批改…`);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
      const ref = reference ? `【参考材料】${reference}\n` : "";
      const prompt =
        lang === "ja"
          ? `你是日语精读与表达教练。请用简洁中文逐项点评下面这位学习者的日语造句：\n1. 助词、动词/形容词活用与语法纠错\n2. 敬体/简体与语境分寸点评\n3. 给出 1-2 个更自然的日语改写（附假名或简明读音）\n\n【练习目标】${task}\n${ref}【学习者习作】\n${userText}`
          : `你是英语精读与写作教练。请用简洁中文逐项点评下面这位学习者的英文习作：\n1. 语法与搭配纠错（指出具体词与原因）\n2. 语气与地道度评价\n3. 给出 1-2 个更自然的改写参考\n\n【练习目标】${task}\n${ref}【学习者习作】\n${userText}`;
      const res = await fetch(cfg.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ model: cfg.model, temperature: 0.3, messages: [{ role: "user", content: prompt }] }),
      });
      if (!res.ok) throw new Error(`接口返回 HTTP ${res.status}`);
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error("模型未返回有效内容。");
      const entry = { model: cfg.model, reply: text, at: Date.now() };
      writeCache((c) => (c[cacheKey] = entry));
      setReply(entry);
    } catch (e) {
      setError(`批改请求失败：${(e as Error).message}。请检查本地 Ollama 是否启动（需允许 CORS）或点击“配置 AI 接口”核对地址与 Key。`);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="rd-ai">
      <div className="chips">
        <button type="button" className="chip-btn" disabled={Boolean(busy)} onClick={evaluate}>
          <Bot size={14} /> AI 批改（可选）
        </button>
        <button type="button" className="chip-btn" onClick={() => setConfig(true)}>
          <Settings2 size={14} /> 配置 AI 接口
        </button>
      </div>
      {busy && <p className="rd-muted">{busy}</p>}
      {error && <p className="rd-ai-error">{error}</p>}
      {reply && !busy && (
        <div className="rd-ai-reply">
          <div className="rd-ai-reply-head">
            <strong>AI 批改建议（{reply.model || "已缓存"}）</strong>
            <span className="chips">
              <button
                type="button"
                className="chip-btn"
                onClick={() => navigator.clipboard?.writeText(reply.reply).then(() => toast("已复制点评", "ok"), () => toast("请手动复制", "warn"))}
              >
                复制点评
              </button>
              <button
                type="button"
                className="chip-btn"
                onClick={() => {
                  writeCache((c) => delete c[cacheKey]);
                  setReply(null);
                }}
              >
                清除
              </button>
            </span>
          </div>
          <pre>{reply.reply}</pre>
        </div>
      )}
      <AICoachConfig open={config} onClose={() => setConfig(false)} />
    </div>
  );
}

/** 配置弹层（可单独挂载）。 */
export function AICoachConfig({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cfg, setCfg] = useState(loadConfig);
  const field = (k: keyof Config) => ({ value: cfg[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setCfg({ ...cfg, [k]: e.target.value }) });
  return (
    <Sheet open={open} onClose={onClose} label="配置可选 AI 批改接口" className="rd-ai-sheet">
      <h3 className="rd-ai-title">AI 语法与表达批改配置（可选 · BYOK）</h3>
      <p className="rd-muted">
        默认完全离线。如需对造句练习或工坊写作做 AI 语法纠错与地道度点评，可连接本机 <strong>Ollama</strong>（免 Key）或任意 OpenAI 兼容接口。配置仅存当前浏览器，不随全站备份导出。
      </p>
      <label className="rd-ai-label">
        接口地址（OpenAI Chat Completions 兼容）
        <input type="url" placeholder={DEFAULTS.endpoint} {...field("endpoint")} />
      </label>
      <label className="rd-ai-label">
        模型名称
        <input type="text" placeholder="qwen2.5:7b / gpt-4o-mini / deepseek-chat" {...field("model")} />
      </label>
      <label className="rd-ai-label">
        API Key（本机 Ollama 留空即可）
        <input type="password" autoComplete="off" placeholder="sk-...（可留空）" {...field("apiKey")} />
      </label>
      <div className="chips rd-ai-actions">
        <button
          type="button"
          className="btn btn-terra"
          onClick={() => {
            localStorage.setItem(KEY, JSON.stringify({ endpoint: cfg.endpoint.trim() || DEFAULTS.endpoint, model: cfg.model.trim() || DEFAULTS.model, apiKey: cfg.apiKey.trim() }));
            toast("AI 接口配置已保存", "ok");
            onClose();
          }}
        >
          保存配置
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setCfg({ ...DEFAULTS })}>
          填入本机 Ollama 预设
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            localStorage.removeItem(KEY);
            setCfg({ ...DEFAULTS });
            onClose();
          }}
        >
          清除配置
        </button>
      </div>
    </Sheet>
  );
}
