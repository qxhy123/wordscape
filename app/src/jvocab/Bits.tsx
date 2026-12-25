import { Volume2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BOOK_LABELS, imageUrl, isTopicArt } from "./data";
import { type CardStatus, type Example, type ImageIndex, type Level } from "./types";

export function LevelBadge({ level }: { level: Level }) {
  return <span className={`chip chip-level lv-${level} jv-level`}>{level}</span>;
}

export function StatusPill({ status }: { status: CardStatus }) {
  const text = { new: "未学习", learning: "学习中", mastered: "已掌握", saved: "已收藏" }[status] || "未学习";
  return <span className={`jv-status jv-status-${status}`}>{text}</span>;
}

export function SpeakBtn({
  onPlay,
  label,
  className = "",
  title = "朗读",
  iconSize = 16,
}: {
  onPlay: () => void | Promise<void>;
  label?: ReactNode;
  className?: string;
  title?: string;
  iconSize?: number;
}) {
  const [on, setOn] = useState(false);
  const run = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setOn(true);
    Promise.resolve(onPlay()).finally(() => setOn(false));
  };
  return (
    <button
      type="button"
      className={`jv-speak ${on ? "is-on" : ""} ${label ? "has-label" : ""} ${className}`}
      onClick={run}
      title={title}
      aria-label={title}
    >
      <Volume2 size={iconSize} strokeWidth={1.8} />
      {label && <span>{label}</span>}
    </button>
  );
}

export function Thumb({
  wordId,
  images,
  size,
  alt,
  className = "",
}: {
  wordId: string;
  images: ImageIndex | null;
  size: "thumb" | "img";
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const key = images?.[wordId];
  if (!key || failed) return null;
  return (
    <img
      className={`jv-img ${isTopicArt(key) ? "is-topic" : ""} ${className}`}
      src={imageUrl(key, size)}
      alt={alt}
      loading={size === "thumb" ? "lazy" : "eager"}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

export function exampleSource(example: Example): string {
  if (example.k === 2) return `表达库${example.t ? ` · ${example.t}` : ""}`;
  const book = example.b ? BOOK_LABELS[example.b] || example.b : "";
  const kind = example.k === 1 ? "用词例句" : "课文原句";
  return [kind, book, example.l || ""].filter(Boolean).join(" · ");
}

export function exampleLinkLabel(example: Example): string {
  return example.k === 2 ? "打开表达库" : example.k === 1 ? "看这句的用词讲解" : "看原句解析";
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="jv-empty">{children}</div>;
}

export function LoadingNote({ text = "正在载入词库…" }: { text?: string }) {
  return <div className="jv-loading">{text}</div>;
}
