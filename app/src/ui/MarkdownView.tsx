import { Fragment, useMemo, type ReactNode } from "react";
import { InteractiveSentence } from "./WordLookup";

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "blockquote"; lines: string[] }
  | { type: "code"; lang: string; content: string }
  | { type: "table"; headers: string[]; aligns: ("left" | "center" | "right")[]; rows: string[][] }
  | { type: "hr" };

const NO_HIGHLIGHT = "\u0000";

function isTableDivider(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function parseTableAlign(cell: string): "left" | "center" | "right" {
  const c = cell.trim();
  const left = c.startsWith(":");
  const right = c.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  return "left";
}

function isBlockStart(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^#{1,6}\s+/.test(t)) return true;
  if (/^```/.test(t)) return true;
  if (/^>\s?/.test(t)) return true;
  if (/^([-*_])\1{2,}\s*$/.test(t)) return true;
  if (/^[-*+]\s+/.test(t)) return true;
  if (/^\d+[.)]\s+/.test(t)) return true;
  return false;
}

function parseMarkdown(raw: string): Block[] {
  let src = raw.replace(/\r\n?/g, "\n").trim();
  // Strip optional YAML frontmatter if present
  if (src.startsWith("---\n")) {
    const end = src.indexOf("\n---", 4);
    if (end !== -1) src = src.slice(end + 4).trim();
  }

  const lines = src.split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed || trimmed === "[TOC]") {
      i++;
      continue;
    }

    // Fenced code block
    const fence = trimmed.match(/^```([\w-]*)\s*$/);
    if (fence) {
      const lang = fence[1] ?? "";
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing fence
      blocks.push({ type: "code", lang, content: buf.join("\n").trimEnd() });
      continue;
    }

    // Heading
    const heading = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}\s*$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // Table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const aligns = splitTableRow(lines[i + 1]).map(parseTableAlign);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && !isBlockStart(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", headers, aligns, rows });
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const qLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "blockquote", lines: qLines.filter((l, idx) => l || idx > 0) });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Paragraph: collect contiguous prose lines
    const para: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i];
      if (!next.trim() || isBlockStart(next)) break;
      if (next.trim().includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) break;
      para.push(next.trim());
      i++;
    }
    blocks.push({ type: "paragraph", text: para.join("\n") });
  }

  return blocks;
}

const INLINE_RE =
  /(`[^`\n]+`|\*\*[^*\n]+?\*\*|__[^_\n]+?__|~~[^~\n]+?~~|\*[^*\n]+?\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\))/g;

function renderTextSpan(text: string, interactiveWords: boolean, key: string): ReactNode {
  if (!interactiveWords || !/[A-Za-z]{2,}/.test(text)) {
    return <Fragment key={key}>{text}</Fragment>;
  }
  return (
    <Fragment key={key}>
      <InteractiveSentence text={text} word={NO_HIGHLIGHT} entryId="" />
    </Fragment>
  );
}

function renderInline(text: string, interactiveWords: boolean, prefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let idx = 0;

  for (const m of text.matchAll(INLINE_RE)) {
    const start = m.index ?? 0;
    if (start > last) {
      out.push(renderTextSpan(text.slice(last, start), interactiveWords, `${prefix}-t${idx++}`));
    }
    const token = m[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      out.push(<code key={`${prefix}-c${idx++}`}>{token.slice(1, -1)}</code>);
    } else if ((token.startsWith("**") && token.endsWith("**")) || (token.startsWith("__") && token.endsWith("__"))) {
      out.push(
        <strong key={`${prefix}-b${idx++}`}>
          {renderInline(token.slice(2, -2), interactiveWords, `${prefix}-bi${idx}`)}
        </strong>,
      );
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      out.push(
        <del key={`${prefix}-d${idx++}`}>
          {renderInline(token.slice(2, -2), interactiveWords, `${prefix}-di${idx}`)}
        </del>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      out.push(
        <em key={`${prefix}-e${idx++}`}>
          {renderInline(token.slice(1, -1), interactiveWords, `${prefix}-ei${idx}`)}
        </em>,
      );
    } else if (m[2] && m[3]) {
      out.push(
        <a key={`${prefix}-a${idx++}`} href={m[3]} target="_blank" rel="noreferrer" className="link">
          {m[2]}
        </a>,
      );
    } else {
      out.push(renderTextSpan(token, interactiveWords, `${prefix}-f${idx++}`));
    }
    last = start + token.length;
  }

  if (last < text.length) {
    out.push(renderTextSpan(text.slice(last), interactiveWords, `${prefix}-e${idx++}`));
  }
  return out;
}

function renderLines(text: string, interactiveWords: boolean, prefix: string): ReactNode {
  const parts = text.split("\n");
  if (parts.length === 1) return renderInline(parts[0], interactiveWords, prefix);
  return parts.map((line, i) => (
    <Fragment key={`${prefix}-l${i}`}>
      {i > 0 && <br />}
      {renderInline(line, interactiveWords, `${prefix}-l${i}`)}
    </Fragment>
  ));
}

export function MarkdownView({
  source,
  interactiveWords = false,
  className = "",
}: {
  source: string;
  interactiveWords?: boolean;
  className?: string;
}) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);

  if (!blocks.length) return null;

  return (
    <div className={`nce-md ${className}`}>
      {blocks.map((block, i) => {
        const key = `b${i}`;
        switch (block.type) {
          case "heading": {
            const cls = `nce-md-h nce-md-h${Math.min(6, Math.max(1, block.level))}`;
            if (block.level <= 2) return <h3 key={key} className={cls}>{renderInline(block.text, interactiveWords, key)}</h3>;
            if (block.level <= 4) return <h4 key={key} className={cls}>{renderInline(block.text, interactiveWords, key)}</h4>;
            return <h5 key={key} className={cls}>{renderInline(block.text, interactiveWords, key)}</h5>;
          }
          case "paragraph":
            return <p key={key}>{renderLines(block.text, interactiveWords, key)}</p>;
          case "ul":
            return (
              <ul key={key}>
                {block.items.map((item, j) => (
                  <li key={j}>{renderInline(item, interactiveWords, `${key}-u${j}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={key}>
                {block.items.map((item, j) => (
                  <li key={j}>{renderInline(item, interactiveWords, `${key}-o${j}`)}</li>
                ))}
              </ol>
            );
          case "blockquote":
            return (
              <blockquote key={key}>
                {block.lines.map((l, j) => (
                  <p key={j}>{renderInline(l, interactiveWords, `${key}-q${j}`)}</p>
                ))}
              </blockquote>
            );
          case "code":
            if (block.lang === "markdown" || block.lang === "md" || !block.lang) {
              return (
                <div key={key} className="nce-md-example">
                  {block.content.split("\n").map((line, j) =>
                    line.trim() ? (
                      <p key={j}>{renderInline(line, interactiveWords, `${key}-ex${j}`)}</p>
                    ) : (
                      <div key={j} className="nce-md-example-gap" />
                    ),
                  )}
                </div>
              );
            }
            return (
              <pre key={key} className="nce-md-pre">
                <code>{block.content}</code>
              </pre>
            );
          case "table":
            return (
              <div key={key} className="nce-md-table-wrap">
                <table className="nce-md-table">
                  <thead>
                    <tr>
                      {block.headers.map((h, j) => (
                        <th key={j} style={{ textAlign: block.aligns[j] ?? "left" }}>
                          {renderInline(h, interactiveWords, `${key}-th${j}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {block.headers.map((_, j) => (
                          <td key={j} style={{ textAlign: block.aligns[j] ?? "left" }}>
                            {renderInline(row[j] ?? "", interactiveWords, `${key}-td${r}-${j}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "hr":
            return <hr key={key} />;
        }
      })}
    </div>
  );
}
