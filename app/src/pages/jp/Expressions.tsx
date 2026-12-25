/* 常用表达分类：按话题比较、听读与自我造句（移植自原站点 japanese/expressions/）。 */
import { useEffect, useMemo, useRef, useState } from "react";
import { loadPrivate, loadPublic } from "../../course/data";
import { go, href, type Route } from "../../lib/router";
import { ExpressionCard } from "../../jp/ExpressionCard";
import { ExpressionProduction } from "../../jp/ExpressionProduction";
import {
  EXPRESSIONS_PAGE_SIZE,
  expressionAudioUrl,
  kanaKey,
  mediaFor,
  type ExpressionPart,
} from "../../jp/expressionsModel";
import { JpToolNav, scrollToSection } from "../../jp/JpToolNav";
import { useLoaded } from "../../jp/shared";
import type { ExpressionEntryView, ExpressionsAudioData, ExpressionsData } from "../../jp/types";
import { useJpAudio, type JpClip } from "../../jp/useJpAudio";
import "../../styles/jp-tools.css";

interface Bundle {
  data: ExpressionsData;
  audio: ExpressionsAudioData;
}

const loadExpressions = () =>
  Promise.all([loadPrivate<ExpressionsData>("expressions"), loadPublic<ExpressionsAudioData>("expressions-audio")]).then(
    ([data, audio]): Bundle => ({ data, audio }),
  );

const SECTIONS = [
  { id: "browse", label: "分类学习" },
  { id: "production", label: "自我造句" },
];

export function ExpressionsPage({ route }: { route: Extract<Route, { page: "tool" }> }) {
  const { data: bundle, error } = useLoaded(loadExpressions, "分类数据未载入，请稍后重试。");
  if (error) return <div className="page jpt-page"><p className="jpt-empty">{error}</p></div>;
  if (!bundle || !bundle.data.categories.length) {
    return (
      <div className="boot" aria-busy="true">
        <span className="spinner" />
      </div>
    );
  }
  return <ExpressionsTool bundle={bundle} rest={route.rest} />;
}

function ExpressionsTool({ bundle, rest }: { bundle: Bundle; rest: string[] }) {
  const { data, audio } = bundle;
  const categories = data.categories;
  const { byId, allEntries } = useMemo(() => {
    const map = new Map<string, ExpressionEntryView>();
    const list = categories.flatMap((c) =>
      c.entries.map((entry) => {
        const value = { ...entry, categoryId: c.id, categoryTitle: c.title };
        map.set(entry.id, value);
        return value;
      }),
    );
    return { byId: map, allEntries: list };
  }, [categories]);
  const bookTitles = useMemo(() => new Map(data.books.map((b) => [b.id, b.title])), [data.books]);

  const [selected, setSelected] = useState(categories[0].id);
  const [query, setQuery] = useState("");
  const [book, setBook] = useState("all");
  const [page, setPage] = useState(0);
  const [targetId, setTargetId] = useState("");
  const [production, setProduction] = useState(categories[0].id);
  const [hideReading, setHideReading] = useState(false);
  const [hideChinese, setHideChinese] = useState(true);
  const [speed, setSpeed] = useState("1");
  const [repeat, setRepeat] = useState("1");
  const player = useJpAudio("读音为日语合成参考音。点击“听词语”或“听例句”开始。");

  const apply = (parts: string[]) => {
    player.stop("已停止播放。点击词语或例句开始听读。");
    setTargetId("");
    const [kind, id] = parts;
    if (kind === "category" && id && (id === "all" || categories.some((c) => c.id === id))) {
      setSelected(id);
      setQuery("");
      setPage(0);
      if (id !== "all") setProduction(id);
    } else if (kind === "entry" && id) {
      const entry = byId.get(id);
      if (!entry) return;
      const category = categories.find((c) => c.id === entry.categoryId);
      setTargetId(id);
      setSelected(entry.categoryId);
      setQuery("");
      setBook("all");
      setPage(Math.floor((category?.entries.findIndex((e) => e.id === id) ?? 0) / EXPRESSIONS_PAGE_SIZE));
      setProduction(entry.categoryId);
      window.setTimeout(() => document.getElementById(`entry-${id}`)?.scrollIntoView({ block: "start" }), 60);
    }
  };

  const routeKey = rest.join("/");
  // “搜索全部类别”只替换地址，保留当前搜索词（与原站点 replaceState 一致）。
  const skipApply = useRef(false);
  useEffect(() => {
    if (skipApply.current) skipApply.current = false;
    else apply(rest);
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    const q = kanaKey(query.trim());
    return allEntries.filter(
      (entry) =>
        (selected === "all" || entry.categoryId === selected) &&
        (book === "all" || entry.references?.some((ref) => ref.bookId === book)) &&
        (!q || kanaKey(`${entry.expression} ${entry.reading} ${entry.meaning} ${entry.usage} ${entry.contrast}`).includes(q)),
    );
  }, [allEntries, selected, book, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / EXPRESSIONS_PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * EXPRESSIONS_PAGE_SIZE, (current + 1) * EXPRESSIONS_PAGE_SIZE);
  const category = categories.find((c) => c.id === selected);

  const playItems = (items: { id: string; part: ExpressionPart; label: string }[]) => {
    if (!items.length) {
      player.say("当前没有可播放的词语。");
      return;
    }
    const clips: JpClip[] = [];
    for (const [i, item] of items.entries()) {
      const media = mediaFor(audio, item.id, item.part);
      if (!media) {
        player.say("播放失败，请检查完整音频目录是否保留，再点击重试。", "error");
        return;
      }
      clips.push({
        url: expressionAudioUrl(media),
        label: item.label,
        key: item.part === "model" ? undefined : item.id,
        meta: `${i + 1}/${items.length}项|${media.label || "日语合成参考音"}`,
      });
    }
    const repeats = repeat === "3" ? 3 : 1;
    void player.play(clips, {
      speed: speed === "0.8" ? 0.8 : 1,
      repeats,
      gap: 1200,
      betweenGap: 500,
      playingText: (clip, i) => {
        const [position, source] = (clip.meta || "").split("|");
        return `${clip.label} · ${position}${repeats > 1 ? ` · 第${i}/3遍` : ""} · ${source}`;
      },
      endedText: () => `已播放完${items.length}项${repeats === 3 ? "，每项3遍" : ""}。`,
      errorText: "播放失败，请检查完整音频目录是否保留，再点击重试。",
    });
  };

  const playOne = (id: string, part: ExpressionPart) => {
    const label =
      part === "model"
        ? `${categories.find((c) => c.id === id)?.title} · 参考句`
        : part === "word"
          ? byId.get(id)?.expression || ""
          : byId.get(id)?.example.japanese || "";
    playItems([{ id, part, label }]);
  };

  const resetList = () => {
    player.stop("已停止播放。");
    setPage(0);
    setTargetId("");
  };

  const useCategory = (id: string) => {
    player.stop("已停止播放。");
    setProduction(id);
    scrollToSection("production-heading", true);
  };

  return (
    <div className={`page jpt-page${hideReading ? " jpt-hide-reading" : ""}${hideChinese ? " jpt-hide-zh" : ""}`}>
      <JpToolNav current="expressions" sections={SECTIONS} />
      <section className="jpt-hero">
        <div className="jpt-hero-copy">
          <p className="eyebrow">标准日本语 · 常见表达</p>
          <h1>
            同一类放在一起，
            <br />
            看清怎样用、怎样说。
          </h1>
          <p className="lede">颜色、时间、物品、外观、性格……先听整词，再听例句；比较搭配和语气，最后用自己的经历造句。</p>
          <div className="chips">
            <span className="chip">{categories.length}个话题</span>
            <span className="chip">{allEntries.length}条表达</span>
            <span className="chip">整词与例句听读</span>
            <span className="chip">原课关联与补充辨析</span>
          </div>
        </div>
        <aside className="jpt-hero-plan">
          <p className="eyebrow">每天学一小类</p>
          <h2>先比较，再自己说</h2>
          <ol>
            <li>选一类，听词语和完整例句。</li>
            <li>展开讲解，看搭配与相近词的区别。</li>
            <li>选两三个表达，写自己的句子。</li>
          </ol>
          <button type="button" className="btn btn-primary" onClick={() => scrollToSection("browse")}>
            开始分类学习 ↓
          </button>
          <p className="jpt-muted">例句为教学新编；课文关联另列出处。</p>
        </aside>
      </section>

      <section id="browse" className="jpt-section" aria-labelledby="browse-heading">
        <div className="jpt-section-head">
          <div>
            <p className="eyebrow">01 / 比较着学</p>
            <h2 id="browse-heading">按话题找表达</h2>
          </div>
          <p>搜索日文、假名或中文。选册只显示有该册课文关联的表达；不选册时也包含标明的补充表达。</p>
        </div>
        <div className="chips jpt-expr-nav" role="group" aria-label="表达类别">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip-btn${selected === c.id ? " is-on" : ""}`}
              aria-pressed={selected === c.id}
              onClick={() => {
                const next = { page: "tool" as const, tool: "expressions" as const, rest: ["category", c.id], params: {} };
                if (routeKey === `category/${c.id}`) apply(next.rest);
                else go(next);
              }}
            >
              {c.title} <small>{c.entries.length}</small>
            </button>
          ))}
        </div>
        <div className="jpt-tools">
          <label className="jpt-field jpt-grow">
            <span>日文、读音或中文</span>
            <input
              className="jpt-input"
              type="search"
              autoComplete="off"
              placeholder="例如：赤い、よじ、温柔"
              value={query}
              onChange={(e) => (setQuery(e.target.value), resetList())}
            />
          </label>
          <label className="jpt-field">
            <span>课文关联</span>
            <select className="jpt-select" value={book} onChange={(e) => (setBook(e.target.value), resetList())}>
              <option value="all">全部内容（含补充）</option>
              {data.books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              resetList();
              setSelected("all");
              if (routeKey !== "category/all") skipApply.current = true;
              go({ page: "tool", tool: "expressions", rest: ["category", "all"], params: {} }, null, true);
            }}
          >
            搜索全部类别
          </button>
          <button type="button" className="btn btn-ghost btn-sm" aria-pressed={hideReading} onClick={() => setHideReading((v) => !v)}>
            {hideReading ? "显示读音" : "遮住读音"}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={!hideChinese}
            title="切换词义、用法辨析和例句翻译"
            onClick={() => setHideChinese((v) => !v)}
          >
            {hideChinese ? "显示中文解释" : "隐藏中文解释"}
          </button>
        </div>
        <div className="jpt-card jpt-zh">
          {category ? (
            <>
              <h3>{category.title}</h3>
              <p>{category.description}</p>
              <div className="jpt-expr-guide">
                {category.guide.map((item) => (
                  <div key={item.title}>
                    <h4>{item.title}</h4>
                    <p>{item.text}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h3>全部常用表达</h3>
              <p>按词语、读音或中文意思跨类别搜索，也可以选回一个话题集中比较。每条讲解保留所属类别。</p>
            </>
          )}
        </div>
        <div className="jpt-audio-bar">
          <label className="jpt-field">
            <span>播放速度</span>
            <select className="jpt-select" value={speed} onChange={(e) => (setSpeed(e.target.value), player.stop("设置已更改，点击词语或例句重新播放。"))}>
              <option value="1">正常</option>
              <option value="0.8">慢一点 · 0.8×</option>
            </select>
          </label>
          <label className="jpt-field">
            <span>单项播放</span>
            <select className="jpt-select" value={repeat} onChange={(e) => (setRepeat(e.target.value), player.stop("设置已更改，点击词语或例句重新播放。"))}>
              <option value="1">听一遍</option>
              <option value="3">跟读三遍</option>
            </select>
          </label>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!visible.length || visible.some((e) => !mediaFor(audio, e.id, "word"))}
            onClick={() => playItems(visible.map((e) => ({ id: e.id, part: "word", label: e.expression })))}
          >
            连读本页词语
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => player.stop("已停止播放。")}>
            停止播放
          </button>
        </div>
        <p className={`jpt-status is-${player.status.tone}`} role="status" aria-live="polite">
          {player.status.text}
        </p>
        <div id="expr-summary" className="jpt-summary">
          <p role="status" aria-live="polite">
            找到{filtered.length}条表达
            {visible.length
              ? ` · 本页${current * EXPRESSIONS_PAGE_SIZE + 1}–${current * EXPRESSIONS_PAGE_SIZE + visible.length}条`
              : ""}
          </p>
          <span className="jpt-muted">每页18条 · 展开查看解析</span>
        </div>
        <div className="jpt-expr-list">
          {visible.length ? (
            visible.map((entry) => (
              <ExpressionCard
                key={entry.id}
                entry={entry}
                audio={audio}
                bookTitles={bookTitles}
                target={targetId === entry.id}
                playing={player.activeKey === entry.id}
                onPlay={playOne}
                onUseCategory={useCategory}
              />
            ))
          ) : (
            <p className="jpt-empty">没有匹配的表达。试试清空搜索、选择全部内容，或搜索全部类别。</p>
          )}
        </div>
        <nav className="jpt-pager" aria-label="表达分页">
          {[-1, 1].map((delta) => (
            <button
              key={delta}
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ order: delta }}
              disabled={delta < 0 ? current === 0 : current >= pages - 1}
              onClick={() => {
                resetList();
                setPage(current + delta);
                scrollToSection("expr-summary");
              }}
            >
              {delta < 0 ? "← 上一页" : "下一页 →"}
            </button>
          ))}
          <span>
            {current + 1} / {pages}
          </span>
        </nav>
      </section>

      <section id="production" className="jpt-section" aria-labelledby="production-heading">
        <div className="jpt-section-head">
          <div>
            <p className="eyebrow">02 / 把表达用起来</p>
            <h2 id="production-heading" tabIndex={-1}>
              用这一类说自己的话
            </h2>
          </div>
          <p>先写两句，至少一句联系自己；自查后再换情境写一句。参考默认收起，页面不自动判断语法对错。</p>
        </div>
        <ExpressionProduction
          categories={categories}
          categoryId={production}
          audio={audio}
          onCategory={(id) => (player.stop("已停止播放。"), setProduction(id))}
          onPlay={playOne}
        />
      </section>
      <p className="jpt-source">
        词条按常用场景人工整理，不宣称穷尽六册词表。课文关联来自本站冻结原文；同一个词在具体句中可能另有含义。例句为教学新编，读音不是逐词音调标注。
      </p>
      <footer className="jpt-footer">
        <p>
          <a href={href({ page: "books", book: 5 })}>返回日语六册</a>
        </p>
      </footer>
    </div>
  );
}
