// 页面加载或渲染失败时的兜底：显示提示与重新加载按钮，不让整页变成空白。
import { Component, type ReactNode } from "react";

const RELOADED_AT = "wordscape:reloaded-at";

/** 发布新版后旧文件会被删除，已打开的旧页面再打开新页面会失败：刷新一次取新版。一分钟内不重复，避免循环刷新。 */
export function reloadWhenOutdated() {
  window.addEventListener("vite:preloadError", () => {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 60_000) return;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    location.reload();
  });
}

export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="boot" role="alert">
        <p>页面没能打开，请检查网络后重新加载。</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>
    );
  }
}
