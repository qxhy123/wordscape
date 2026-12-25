// 我的 → 数据与备份：全站快照（原 home.html 备份区）与资源源（原 content-source.js）。
import { Archive, ClipboardCopy, Cloud, Download, RefreshCw, Upload, UploadCloud, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { importBackup } from "../store/store";
import { toast } from "../ui/Toast";
import { getContentSource, probeContentSource, setContentSource } from "./contentSource";
import { applySnapshot, backupKindOf, collectSnapshot, downloadSnapshot, snapshotSizeKb } from "./legacy";
import { fetchLanUrls, lastSyncLabel, probeSyncService, pullSync, pushSync, startAutoSync } from "./sync";

type Status = { text: string; kind?: "ok" | "err" };

export function BackupBox() {
  const file = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ text: "" });
  const [, bump] = useState(0);
  const snap = collectSnapshot();

  const restore = async (f: File) => {
    if (f.size > 35 * 1024 * 1024) return setStatus({ text: "文件超过 35 MB 上限。", kind: "err" });
    const text = await f.text();
    const kind = backupKindOf(text);
    if (!kind) return setStatus({ text: "导入失败：不是言洲或全站快照的备份文件。", kind: "err" });
    if (!confirm("导入备份会覆盖同名的本机学习记录，确定继续吗？")) return;
    try {
      if (kind === "snapshot") {
        const r = applySnapshot(text);
        setStatus({
          text: `已成功恢复 ${r.keys} 项全站学习记录${r.cards !== undefined ? `（含 ${r.cards} 个词的记忆）` : ""}。`,
          kind: "ok",
        });
      } else {
        const r = importBackup(text);
        if (!r.ok) throw new Error(r.error);
        setStatus({ text: `已恢复 ${r.cards} 个词的记忆与课文进度。`, kind: "ok" });
      }
      toast("备份已恢复", "ok");
    } catch (e) {
      setStatus({ text: `导入失败：${(e as Error).message || "JSON 格式错误"}`, kind: "err" });
    }
    bump((n) => n + 1);
  };

  return (
    <div className="hub-box" id="backup">
      <h4>
        <Archive size={16} /> 全站数据快照
      </h4>
      <p className="muted" style={{ margin: 0 }}>
        当前本机共有 <b>{snap.keyCount} 项</b>本地学习记录（约 {snapshotSizeKb(snap)} KB），覆盖言洲词汇记忆与课文进度、新概念四册精读/难句收藏/造句草稿、整课工坊、词光书房、标日六册与日语词汇/五十音/汉字/常用表达。可一键导出为单个 JSON 快照，在任意浏览器恢复；旧版「学习总览」导出的快照也能直接导入。
      </p>
      <div className="hub-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            const n = downloadSnapshot();
            setStatus({ text: `已导出全站快照，共包含 ${n} 项本地存储记录。`, kind: "ok" });
          }}
        >
          <Download size={17} /> 导出全站快照（JSON）
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => file.current?.click()}>
          <Upload size={17} /> 导入备份 / 快照
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            const s = collectSnapshot();
            navigator.clipboard?.writeText(JSON.stringify(s)).then(
              () => setStatus({ text: `已复制全站快照（${s.keyCount} 项记录）到剪贴板。`, kind: "ok" }),
              () => setStatus({ text: "当前环境不支持直接写入剪贴板，请使用“导出全站快照”。", kind: "err" }),
            );
          }}
        >
          <ClipboardCopy size={17} /> 复制快照
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void restore(f).finally(() => (e.target.value = ""));
          }}
        />
      </div>
      <p className={`hub-status${status.kind ? ` is-${status.kind}` : ""}`} role="status">
        {status.text}
      </p>
    </div>
  );
}

export function ContentSourceBox() {
  const [value, setValue] = useState(getContentSource);
  const [saved, setSaved] = useState(getContentSource);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>({
    text: getContentSource() ? "已设置自定义资源源。" : "未设置：使用同源站点或构建时配置的资源源。",
  });

  const save = async () => {
    const raw = value.trim();
    if (!raw) {
      setContentSource("");
      setSaved("");
      setStatus({ text: "已清除资源源，改用默认地址。", kind: "ok" });
      return;
    }
    setBusy(true);
    setStatus({ text: "正在检测…" });
    try {
      if (!(await probeContentSource(raw))) {
        setStatus({ text: "读取不到 <地址>/app/public/data/lessons/b3.json：请检查地址、上传前缀与 CORS（未保存）。", kind: "err" });
        return;
      }
      const base = setContentSource(raw);
      setSaved(base);
      setValue(base);
      setStatus({ text: `已保存并连通：${base}。打开任意课文即可读取。`, kind: "ok" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hub-box" id="content-source">
      <h4>
        <Cloud size={16} /> 课程资源源（课文正文 · 逐句录音 · 视频）
      </h4>
      <p className="muted" style={{ margin: 0 }}>
        公开站点不含新概念与标日课文正文、录音和视频。用 <code>scripts/sync-r2.sh</code> 上传到自己的 R2 后，在这里填写其公共地址（如 <code>https://pub-xxxx.r2.dev/site</code>），只保存在本浏览器。
      </p>
      <form
        className="hub-actions"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          type="url"
          className="hub-input"
          placeholder="https://pub-xxxx.r2.dev/site"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="课程资源源 URL"
        />
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "检测中…" : "保存并检测"}
        </button>
        {saved && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setContentSource("");
              setSaved("");
              setValue("");
              setStatus({ text: "已清除资源源，改用默认地址。", kind: "ok" });
            }}
          >
            清除
          </button>
        )}
      </form>
      <p className={`hub-status${status.kind ? ` is-${status.kind}` : ""}`} role="status">
        {status.text}
      </p>
    </div>
  );
}

/** 局域网同步（原 assets/sync.js）：仅在 scripts/serve.mjs 本地服务下可用。 */
export function SyncBox() {
  const [state, setState] = useState<"probe" | "on" | "off">("probe");
  const [lan, setLan] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>({ text: "" });
  const [last, setLast] = useState(lastSyncLabel);

  useEffect(() => {
    let alive = true;
    void probeSyncService().then(async (ok) => {
      if (!alive) return;
      setState(ok ? "on" : "off");
      if (!ok) return;
      startAutoSync();
      // 与原站相同：手机 / iPad 访问本页时用局域网地址，路径换成言洲当前路径。
      const urls = await fetchLanUrls();
      if (alive) setLan(urls.map((u) => `${new URL(u).origin}${location.pathname}`));
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="hub-box" id="lan-sync">
      <h4>
        <Wifi size={16} /> 局域网同步
        <span className={`hub-dot${state === "on" ? " is-on" : ""}`} aria-hidden="true" />
      </h4>
      {state === "on" ? (
        <>
          <p className="muted" style={{ margin: 0 }}>
            已连接本机同步服务（<code>user-data.json</code>）：切走页面或每 15 秒自动推送。最近同步 {last}。
          </p>
          <div className="hub-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                if (!confirm("从本机拉取会覆盖当前浏览器里的同名学习记录，确定继续？")) return;
                try {
                  const n = await pullSync();
                  setStatus(n ? { text: `已拉取并恢复 ${n} 项记录。`, kind: "ok" } : { text: "本机暂无同步记录。" });
                } catch (e) {
                  setStatus({ text: `拉取失败：${(e as Error).message}`, kind: "err" });
                }
                setLast(lastSyncLabel());
              }}
            >
              <RefreshCw size={16} /> 从本机拉取最新
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                const ok = await pushSync(true);
                setStatus(ok ? { text: "已推送保存到 user-data.json。", kind: "ok" } : { text: "同步失败，请检查本地服务是否运行。", kind: "err" });
                setLast(lastSyncLabel());
              }}
            >
              <UploadCloud size={16} /> 立即推送到本机
            </button>
          </div>
          {lan.length > 0 && (
            <div className="hub-lan">
              <span>手机 / iPad 同 Wi-Fi 访问：</span>
              {lan.map((u) => (
                <span key={u} className="hub-actions">
                  <code>{u}</code>
                  <button
                    type="button"
                    className="hub-pill"
                    onClick={() =>
                      navigator.clipboard?.writeText(u).then(
                        () => setStatus({ text: "已复制局域网链接。", kind: "ok" }),
                        () => setStatus({ text: "请手动选中上方链接复制。", kind: "err" }),
                      )
                    }
                  >
                    复制链接
                  </button>
                </span>
              ))}
              <span>（Safari 点“分享 → 添加到主屏幕”即可全屏使用）</span>
            </div>
          )}
          <p className={`hub-status${status.kind ? ` is-${status.kind}` : ""}`} role="status">
            {status.text}
          </p>
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          {state === "probe"
            ? "正在检测本机同步服务…"
            : "未检测到本机同步服务。在电脑上运行 node scripts/serve.mjs 打开本站，即可在同一 Wi-Fi 下的手机 / iPad 间自动同步学习记录（保存到 user-data.json）。"}
        </p>
      )}
    </div>
  );
}
