// 可折叠分区：用词精读、语气与分寸、跨课同类句型。
import { useEffect, useState } from "react";
import type { BookId } from "../atlas/types";
import { loadPrivate } from "../course/data";
import { taxonomyEn } from "../grammar/taxonomyEn";
import { taxonomyJa } from "../grammar/taxonomyJa";
import { href } from "../lib/router";
import { hlProps, type HlBind } from "./Analysis";
import { useReader } from "./context";
import type { ReaderSentence } from "./types";

interface FoldProps {
  sentence: ReaderSentence;
  bind: HlBind;
  open: boolean;
  onToggle: (open: boolean) => void;
}

export function WordingFold({ sentence, bind, open, onToggle }: FoldProps) {
  const { lang } = useReader();
  const wording = sentence.deepDive?.wording || [];
  if (!wording.length) return null;
  const preview = wording.slice(0, 3).map((w) => w.expression).join(" / ");
  return (
    <details className="rd-fold" id={`${sentence.id}-wording`} open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary>
        {lang === "ja" ? "④ 用词、读音与搭配" : "⑤ 用词与搭配精读"}（{wording.length} 词 · <span lang={lang}>{preview}</span>）
      </summary>
      {wording.map((w, i) => {
        const t = hlProps(bind, w.expression);
        const ex = lang === "ja" ? w.example?.japanese : w.example?.english;
        return (
          <section key={i} id={`${sentence.id}-word-${i + 1}`} {...t} className={`${t.className} rd-word-note`}>
            <h4 lang={lang}>{w.expression}</h4>
            {lang === "ja" && w.reading && <p className="rd-reading" lang="ja">{w.reading}</p>}
            <dl>
              <dt>词性与本句义</dt>
              <dd>{w.sense}</dd>
              <dt>搭配与句法</dt>
              <dd>{w.usage}</dd>
              <dt>辨析与替换限制</dt>
              <dd>{w.contrast}</dd>
            </dl>
            {ex && <p className="rd-example" lang={lang}>{ex}</p>}
            {w.example?.chinese && <p className="rd-example-zh">{w.example.chinese}</p>}
          </section>
        );
      })}
    </details>
  );
}

function LookupLinks({ expression }: { expression: string }) {
  const { lang } = useReader();
  if (lang === "ja") {
    const clean = expression.replace(/[「」『』（）()・、。！？\s]/g, "").trim();
    if (!clean) return null;
    const q = encodeURIComponent(clean);
    return (
      <p className="rd-lookup">
        <a className="chip chip-btn" href={href({ page: "tool", tool: "jvocab", rest: [], params: { q: clean } })}>N5–N1 本地查词</a>
        <a className="chip chip-btn" href={`https://jisho.org/search/${q}`} target="_blank" rel="noopener noreferrer">Jisho 词典 ↗</a>
        <a className="chip chip-btn" href={`https://www.weblio.jp/content/${q}`} target="_blank" rel="noopener noreferrer">Weblio 辞书 ↗</a>
      </p>
    );
  }
  const clean = expression.replace(/[’']/g, "'").replace(/[^A-Za-z0-9'\-\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const q = encodeURIComponent(clean);
  return (
    <p className="rd-lookup">
      <a className="chip chip-btn" href={href({ page: "atlas", q: clean })}>词光本地查词</a>
      <a className="chip chip-btn" href={`https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q=${q}`} target="_blank" rel="noopener noreferrer">剑桥词典核对 ↗</a>
      <a className="chip chip-btn" href={`https://www.oxfordlearnersdictionaries.com/search/english/?q=${q}`} target="_blank" rel="noopener noreferrer">牛津词典核对 ↗</a>
    </p>
  );
}

export function UsageFold({ sentence, bind, open, onToggle }: FoldProps) {
  const { lang } = useReader();
  const notes = sentence.usageNotes || [];
  if (!notes.length) return null;
  const preview = notes.slice(0, 2).map((n) => n.expression).join(" / ");
  return (
    <details className="rd-fold" id={`${sentence.id}-usage`} open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary>
        {lang === "ja" ? "⑤ 语气、关系与场合" : "⑥ 语气、语境与分寸"}（{notes.length} 处 · <span lang={lang}>{preview}</span>）
      </summary>
      {notes.map((note, i) => {
        const t = hlProps(bind, note.expression);
        const evidence = (note.evidence || []).filter((s) => /^https:\/\//.test(s.url || ""));
        return (
          <section key={i} id={`${sentence.id}-usage-note-${i + 1}`} {...t} className={`${t.className} rd-usage-note`}>
            <h4 lang={lang}>{note.expression}</h4>
            <dl className="rd-usage-core">
              <dt>放在本句里是什么意思</dt>
              <dd>{note.meaning}</dd>
              <dt>说话态度与言外之意</dt>
              <dd>{note.stance}</dd>
              <dt>语体与常见场合</dt>
              <dd>{note.register}</dd>
            </dl>
            <h5>适合怎样的情境</h5>
            <ul>{(note.contexts || []).map((c, k) => <li key={k}>{c}</li>)}</ul>
            {note.caution && (
              <div className="rd-caution">
                <h5>面对什么人，要注意什么分寸</h5>
                <p>{note.caution}</p>
              </div>
            )}
            <h5>换一种说法，语气怎么变</h5>
            {(note.alternatives || []).map((a, k) => (
              <div key={k} className="rd-compare">
                <p className="rd-usage-line" lang={lang}>{lang === "ja" ? a.japanese : a.english}</p>
                <p>{a.difference}</p>
              </div>
            ))}
            <h5>放进新情境里使用</h5>
            {(note.examples || []).map((ex, k) => (
              <div key={k} className="rd-compare">
                <p className="rd-usage-line" lang={lang}>{lang === "ja" ? ex.japanese : ex.english}</p>
                {lang === "ja" && ex.chinese && <p>{ex.chinese}</p>}
                <p className={lang === "ja" ? "rd-muted" : undefined}>{ex.context}</p>
              </div>
            ))}
            <p className="rd-muted rd-small">替换说法和例句为教学示例；态度与分寸须结合所述关系和情境理解。</p>
            {evidence.length ? (
              <details className="rd-evidence">
                <summary>词义依据与解读范围</summary>
                <ul>
                  {evidence.map((s, k) => (
                    <li key={k}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer">{s.url!.replace(/^https:\/\/([^/]+).*$/, "$1")}</a>：{s.supports}
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              <p className="rd-muted rd-small">本项语境分析依据本课上下文，可点击下方词典入口进一步核对词条用法。</p>
            )}
            <LookupLinks expression={note.expression} />
          </section>
        );
      })}
    </details>
  );
}

type SearchRow = [number | string, string, string, string, string, number[]];
interface SearchIndex {
  items: SearchRow[];
  lessons: Record<string, string>;
  tags: string[];
}
interface Related {
  book: BookId;
  lid: string;
  sid: string;
  text: string;
  zh: string;
  title: string;
  reason: string;
}

const JP_KEYS_ORDER = ["beginner-1", "beginner-2", "intermediate-1", "intermediate-2", "advanced-1", "advanced-2"];
const JP_SHORT = ["初级上", "初级下", "中级上", "中级下", "高级上", "高级下"];
const EN_SHORT = ["", "第一册", "第二册", "第三册", "第四册"];

export function RelatedFold({ sentence }: { sentence: ReaderSentence }) {
  const { lang, bookId } = useReader();
  const tags = sentence.grammarTags || [];
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Related[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open || items) return;
    let alive = true;
    const tagSet = new Set(tags);
    const tax = lang === "ja" ? taxonomyJa : taxonomyEn;
    const topicSet = new Set(tax.topicsForTags(tags));
    const curLesson = sentence.id.split("-")[0];
    loadPrivate<SearchIndex>(lang === "ja" ? "search-ja" : "search-en")
      .then((idx) => {
        const scored: (Related & { score: number })[] = [];
        for (const [b, lid, sid, text, zh, tIdx] of idx.items) {
          const rowBook = lang === "ja" ? 5 + JP_KEYS_ORDER.indexOf(String(b)) : Number(b);
          if (rowBook === bookId && lid === curLesson) continue;
          const rTags = tIdx.map((i) => idx.tags[i]);
          const shared = rTags.filter((t) => tagSet.has(t));
          const sharedTopics = tax.topicsForTags(rTags).filter((t) => topicSet.has(t));
          const lenOk = lang === "ja" ? text.length >= 12 && text.length <= 70 : text.length >= 28 && text.length <= 160;
          const score = shared.length * 5 + sharedTopics.length * 2 + (rowBook !== bookId ? 1 : 0) + (lenOk ? 1 : 0);
          if (score < 4) continue;
          const reason = shared.length
            ? shared.slice(0, 2).join(" · ")
            : sharedTopics.slice(0, 2).map((t) => tax.byId(t)?.label || t).join(" · ");
          scored.push({ book: rowBook, lid, sid, text, zh, title: idx.lessons[`${b}|${lid}`] || "", reason, score });
        }
        scored.sort((a, c) => c.score - a.score);
        const picked: Related[] = [];
        const seen = new Set<string>();
        const perBook: Record<number, number> = {};
        for (const it of scored) {
          const k = `${it.book}|${it.lid}`;
          if (seen.has(k) || (perBook[it.book] || 0) >= 2) continue;
          seen.add(k);
          perBook[it.book] = (perBook[it.book] || 0) + 1;
          picked.push(it);
          if (picked.length >= 4) break;
        }
        picked.sort((a, c) => a.book - c.book);
        if (alive) setItems(picked);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [open, items, tags, sentence.id, lang, bookId]);
  if (!tags.length) return null;
  const bookName = (b: BookId) => (lang === "ja" ? `标日${JP_SHORT[b - 5] || ""}` : `新概念${EN_SHORT[b] || ""}`);
  return (
    <details className="rd-fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>🔁 跨课 / 跨册同类句型复现</summary>
      {failed ? (
        <p className="rd-muted">加载跨册索引失败，请稍后再试。</p>
      ) : !items ? (
        <p className="rd-muted">{lang === "ja" ? "展开加载标日六册同类句型对照…" : "展开加载同类句型对照…"}</p>
      ) : !items.length ? (
        <p className="rd-muted">暂未找到其他课里的同类句型。</p>
      ) : (
        <ul className="rd-related">
          {items.map((m) => (
            <li key={`${m.book}-${m.sid}`}>
              <a href={href({ page: "read", book: m.book, lesson: m.lid, s: m.sid })}>
                <div className="rd-related-meta">
                  <strong>{bookName(m.book)} · {m.lid}</strong> {m.title}
                  <span>{m.reason}</span>
                </div>
                <div className="rd-related-text" lang={lang}>{m.text}</div>
                <div className="rd-muted">{m.zh}</div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
