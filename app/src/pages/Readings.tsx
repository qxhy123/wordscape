import { useEffect, useState } from "react";
import { APP_EN, APP_NAME } from "../config";
import { loadReadingArticle, loadReadingIndex, type ReadingArticle as Article, type ReadingItem } from "../readings/data";
import { ReadingArticle } from "../readings/ReadingArticle";
import { ReadingLibrary } from "../readings/ReadingLibrary";
import { href, type Route } from "../lib/router";
import "../styles/readings.css";
import "../styles/readings-article.css";
import "../styles/readings-quiz.css";

const DEFAULT_TITLE = `${APP_NAME} ${APP_EN} · 一词一画，一课一程`;
const libraryHref = () => href({ page: "tool", tool: "readings", rest: [], params: {} });

export function ReadingsPage({ route }: { route: Route }) {
  const id = route.page === "tool" ? route.rest[0] || "" : "";
  const [items, setItems] = useState<ReadingItem[] | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [article, setArticle] = useState<{ article: Article; item: ReadingItem } | null>(null);
  const [articleError, setArticleError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let alive = true;
    setIndexError(null);
    loadReadingIndex()
      .then((list) => {
        if (alive) setItems(list);
      })
      .catch((err: unknown) => {
        if (alive) setIndexError(err instanceof Error ? err.message : "书房索引加载失败");
      });
    return () => {
      alive = false;
    };
  }, [retry]);

  useEffect(() => {
    if (!id || !items) {
      setArticle(null);
      setArticleError(null);
      return;
    }
    const item = items.find((x) => x.id === id);
    if (!item) {
      setArticle(null);
      setArticleError("missing");
      return;
    }
    let alive = true;
    setArticle(null);
    setArticleError(null);
    loadReadingArticle(item)
      .then((loaded) => {
        if (alive) setArticle({ article: loaded, item });
      })
      .catch((err: unknown) => {
        if (alive) setArticleError(err instanceof Error ? err.message : "短文加载失败");
      });
    return () => {
      alive = false;
    };
  }, [id, items, retry]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (id) {
      const title = article?.article.title || "短文";
      document.title = `${title} · 书房 · ${APP_NAME} ${APP_EN}`;
    } else {
      document.title = `书房 · ${APP_NAME} ${APP_EN}`;
    }
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [id, article]);

  const loading = !items || (id && !article && !articleError);
  if (loading && !indexError) {
    return (
      <section className="page rd-page">
        <div className="rd-loading" role="status" aria-live="polite">
          <span className="rd-spinner" aria-hidden="true" />
          <p>{id ? "正在翻开短文…" : "正在整理书房…"}</p>
        </div>
      </section>
    );
  }

  if (indexError) {
    return (
      <section className="page rd-page rd-missing">
        <p className="eyebrow">READING ROOM</p>
        <h1>书房暂时打不开</h1>
        <p>{indexError}</p>
        <button type="button" className="btn btn-primary" onClick={() => setRetry((n) => n + 1)}>
          再试一次
        </button>
      </section>
    );
  }

  if (!items) return null;

  if (!id) return <ReadingLibrary items={items} />;

  if (articleError === "missing") {
    return (
      <section className="page rd-page rd-missing">
        <p className="eyebrow">READING ROOM</p>
        <h1>没有找到这篇短文</h1>
        <p>{id} 不在离线短文库里。</p>
        <a className="btn btn-primary" href={libraryHref()}>
          返回书房
        </a>
      </section>
    );
  }

  if (articleError) {
    return (
      <section className="page rd-page rd-missing">
        <p className="eyebrow">READING ROOM</p>
        <h1>这篇短文没有载入</h1>
        <p>{articleError}</p>
        <div className="rd-error-actions">
          <button type="button" className="btn btn-primary" onClick={() => setRetry((n) => n + 1)}>
            重新载入
          </button>
          <a className="btn btn-ghost" href={libraryHref()}>
            返回书房
          </a>
        </div>
      </section>
    );
  }

  if (!article) {
    return (
      <section className="page rd-page">
        <div className="rd-loading" role="status" aria-live="polite">
          <span className="rd-spinner" aria-hidden="true" />
          <p>正在翻开短文…</p>
        </div>
      </section>
    );
  }

  return <ReadingArticle key={article.article.id} article={article.article} item={article.item} items={items} />;
}
