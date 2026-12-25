// 不规则动词汇总：新概念四册逐句 verbForms 统计的三态变化 × 真实课文例句；支持按册、规律筛选与遮盖自测。
import { ArrowLeft, ArrowRight, Eye, EyeOff, Map as MapIcon, Search } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { BookId } from "../atlas/types";
import { loadPrivate, loadPublic } from "../course/data";
import { bookShort, EN_BOOKS } from "../grammar/shared";
import { LoadError, Loading } from "../grammar/ui";
import { href, type Route } from "../lib/router";
import "../styles/grammar.css";

type Example = [number, string, string, string, string, string];
interface IrregItem {
  base: string;
  past: string;
  part: string;
  zh: string;
  pattern: string;
  coreAux?: number;
  counts: number[];
  total: number;
  forms: string[];
  examples: Example[];
}
interface IrregIndex {
  totalVerbs: number;
  items: IrregItem[];
}
/** 通用不规则动词词典：原形 → [过去式, 过去分词, 中文, 规律, 是否核心助动词]。 */
interface IrregDict {
  dict: Record<string, [string, string, string, string, number]>;
}

const PATTERNS = [
  ["all", "全部"],
  ["ABC", "ABC 三态全变"],
  ["ABB", "ABB 过/分同形"],
  ["ABA", "ABA 原/分同形"],
  ["AAA", "AAA 三态同形"],
  ["AAB", "AAB 原/过同形"],
] as const;

/** 例句里把实际出现的不规则词形标色。 */
function FormMark({ text, form }: { text: string; form: string }) {
  const f = form.trim();
  if (!f) return <>{text}</>;
  const parts = text.split(new RegExp(`\\b(${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})\\b`, "gi"));
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className="ir-hit">{p}</span> : <Fragment key={i}>{p}</Fragment>))}</>;
}

export function IrregularPage({ route }: { route: Extract<Route, { page: "irregular" }> }) {
  const [idx, setIdx] = useState<IrregIndex | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [scope, setScope] = useState<BookId | 0>(0);
  const [pattern, setPattern] = useState<string>("all");
  const [aux, setAux] = useState(false);
  const [quiz, setQuiz] = useState(false);
  const [query, setQuery] = useState("");
  const [dict, setDict] = useState<IrregDict["dict"] | null>(null);
  const focus = route.verb?.toLowerCase() || "";

  useEffect(() => {
    let live = true;
    loadPrivate<IrregIndex>("irregular-index").then(
      (d) => live && setIdx(d),
      (e) => live && setError(e),
    );
    loadPublic<IrregDict>("irregular-dict").then(
      (d) => live && setDict(d.dict),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!idx) return;
    if (focus) {
      // be / have / do 等核心助动词默认隐藏；直达时自动纳入。
      if (idx.items.find((it) => it.base === focus)?.coreAux) setAux(true);
      requestAnimationFrame(() => document.querySelector(`[data-irreg-base="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: "start" }));
    } else window.scrollTo(0, 0);
  }, [idx, focus]);

  const countOf = (it: IrregItem) => (scope ? it.counts?.[scope - 1] || 0 : it.total);
  const { pool, patternCounts } = useMemo(() => {
    const pool = (idx?.items ?? []).filter((it) => (aux || !it.coreAux) && (!scope || (it.counts?.[scope - 1] ?? 0) > 0));
    const patternCounts: Record<string, number> = { all: pool.length };
    for (const it of pool) patternCounts[it.pattern] = (patternCounts[it.pattern] || 0) + 1;
    return { pool, patternCounts };
  }, [idx, aux, scope]);

  if (error) return <LoadError error={error} />;
  if (!idx) return <Loading text="正在载入不规则动词汇总…" />;
  const q = query.trim().toLowerCase();
  const list = pool
    .filter((it) => (pattern === "all" || it.pattern === pattern) && (!q || `${it.base} ${it.past} ${it.part} ${it.zh} ${it.pattern}`.toLowerCase().includes(q)))
    .sort((a, b) => countOf(b) - countOf(a) || a.base.localeCompare(b.base));
  const occ = list.reduce((n, it) => n + countOf(it), 0);
  // 直达的动词不在四册课文统计里时，用通用词典给出三态。
  const dictOnly = focus && !idx.items.some((it) => it.base === focus) ? dict?.[focus] : undefined;

  return (
    <div className="page gr-page">
      <div className="gr-backs">
        <a className="link gr-back" href={href({ page: "grammar", book: 3 })}>
          <ArrowLeft size={14} /> 返回语法索引
        </a>
        <a className="link" href={href({ page: "grammar-map", lang: "en" })}>
          <MapIcon size={14} /> 跨四册语法阶梯地图
        </a>
      </div>
      <header className="page-head">
        <p className="eyebrow">Irregular verbs</p>
        <h1 className="gr-title">不规则动词汇总</h1>
        <p className="lede">
          基于新概念英语一至四册 5,346 句逐句 <code>verbForms</code> 精确统计（不含名词/形容词同形误报）。当前筛选展示 <strong>{list.length}</strong> 个不规则动词，共{" "}
          <strong>{occ}</strong> 处真实课文原句。
        </p>
      </header>
      <div className="gr-card gr-toolbar gr-toolbar-col">
        <div className="gr-toolbar-row">
          <div className="gr-pills" role="group" aria-label="统计范围">
            <button type="button" className={`chip-btn${!scope ? " is-on" : ""}`} onClick={() => setScope(0)}>
              跨四册汇总
            </button>
            {EN_BOOKS.map((b) => (
              <button key={b} type="button" className={`chip-btn${scope === b ? " is-on" : ""}`} onClick={() => setScope(b)}>
                仅看{bookShort(b)}
              </button>
            ))}
          </div>
          <div className="gr-pills">
            <button type="button" className={`chip-btn${aux ? " is-on" : ""}`} aria-pressed={aux} onClick={() => setAux(!aux)}>
              含 be / have / do
            </button>
            <button type="button" className={`chip-btn${quiz ? " is-on" : ""}`} aria-pressed={quiz} onClick={() => setQuiz(!quiz)}>
              {quiz ? <EyeOff size={14} /> : <Eye size={14} />} {quiz ? "退出三态自测" : "遮盖 V2/V3 自测"}
            </button>
          </div>
        </div>
        <div className="gr-toolbar-row">
          <div className="segmented" role="group" aria-label="按变化规律筛选">
            {PATTERNS.map(([k, label]) => (
              <button key={k} type="button" className={pattern === k ? "is-on" : ""} onClick={() => setPattern(k)}>
                {label} ({patternCounts[k] || 0})
              </button>
            ))}
          </div>
          <label className="gr-search">
            <Search size={15} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索原形 / 过去式 / 过去分词 / 中文…" />
          </label>
        </div>
      </div>
      {dictOnly && (
        <div className="gr-card ir-dict">
          <span className="ir-forms" lang="en">
            <strong>{focus}</strong>
            <span className="ir-arrow">→</span>
            <span>{dictOnly[0]}</span>
            <span className="ir-arrow">→</span>
            <span>{dictOnly[1]}</span>
          </span>
          <span className={`ir-badge ir-${dictOnly[3]}`}>{dictOnly[3]}</span>
          <span className="ir-zh">{dictOnly[2]}</span>
          <span className="muted">新概念四册课文中未出现该动词的过去式/过去分词。</span>
        </div>
      )}
      <div className={`ir-list${quiz ? " is-quiz" : ""}`}>
        {list.length ? (
          list.map((it) => <VerbRow key={it.base} it={it} scope={scope} count={countOf(it)} open={focus === it.base} />)
        ) : (
          <p className="gr-card muted">当前筛选条件下没有匹配的不规则动词。</p>
        )}
      </div>
    </div>
  );
}

function VerbRow({ it, scope, count, open }: { it: IrregItem; scope: BookId | 0; count: number; open: boolean }) {
  const [isOpen, setOpen] = useState(open);
  useEffect(() => setOpen(open), [open]);
  const examples = scope ? it.examples.filter((e) => e[0] === scope) : it.examples;
  const dist = EN_BOOKS.map((b) => (it.counts?.[b - 1] ? `${bookShort(b)}×${it.counts[b - 1]}` : "")).filter(Boolean).join(" · ");
  return (
    <details
      className="gr-card ir-item"
      open={isOpen}
      data-irreg-base={it.base}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="ir-row">
        <span className="ir-forms" lang="en">
          <strong>{it.base}</strong>
          <span className="ir-arrow">→</span>
          <span className="ir-mask">{it.past}</span>
          <span className="ir-arrow">→</span>
          <span className="ir-mask">{it.part}</span>
        </span>
        <span className={`ir-badge ir-${it.pattern}`}>{it.pattern}</span>
        <span className="ir-zh">{it.zh}</span>
        <span className="ir-count">{count} 处</span>
      </summary>
      {isOpen && (
        <div className="ir-detail">
          <p className="muted">
            四册分布：{dist} · 课文实际词形：<code lang="en">{it.forms.join(" / ")}</code>
          </p>
          <ul className="ir-examples">
            {examples.map(([vol, lid, sid, form, en, zh]) => (
              <li key={`${sid}-${form}`}>
                <a href={href({ page: "read", book: vol as BookId, lesson: lid, s: sid })}>
                  <div className="ir-ex-meta">
                    <strong>
                      {bookShort(vol as BookId)} · {lid}
                    </strong>
                    <span>{sid}</span>
                    <code className="ir-ex-form" lang="en">
                      {form}
                    </code>
                    <ArrowRight size={13} />
                  </div>
                  <div className="ir-ex-en" lang="en">
                    <FormMark text={en} form={form} />
                  </div>
                  <div className="ir-ex-zh">{zh}</div>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
