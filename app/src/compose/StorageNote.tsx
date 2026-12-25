import type { BookId } from "../atlas/types";
import { href } from "../lib/router";
import { isJapaneseBookId } from "./types";

export function StorageNote({ available, book }: { available: boolean; book: BookId }) {
  if (!available) {
    return (
      <p className="muted cp-storage">
        当前浏览器无法保存后续修改，暂存在本页；刷新或关闭后可能丢失。
      </p>
    );
  }
  if (isJapaneseBookId(book)) {
    return <p className="muted cp-storage">草稿自动保存在当前浏览器，各册分别保存。</p>;
  }
  return (
    <p className="muted cp-storage">
      草稿自动保存在当前浏览器，各册分别保存。需要备份全部草稿请前往{" "}
      <a href={href({ page: "me" })}>我的 → 数据与备份</a>。
    </p>
  );
}
