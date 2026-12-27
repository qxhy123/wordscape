#!/usr/bin/env bash
# 把公开仓库之外的私有内容（课文正文、引用原文的练习/工坊/索引、录音；加 --videos 再含课文视频）
# 上传到 Cloudflare R2 的 <prefix>/ 下，目录结构与本仓库一致，供在线版 Service Worker 兜底读取。
#
#   brew install rclone && rclone config        # 新建名为 r2 的 S3 兼容远端（Provider: Cloudflare）
#   R2_TARGET="r2:<bucket>" scripts/sync-r2.sh [--videos]
#
# 上传后在在线版「学习总览 → 资源源」填写：https://<R2 公共域名>/<prefix>（默认 prefix 为 site）。
# 视频合计约 8.5 GB，注意 R2 免费额度为 10 GB。
set -euo pipefail
cd "$(dirname "$0")/.."

: "${R2_TARGET:?请设置 R2_TARGET，例如 R2_TARGET=\"r2:wordscape\"}"
command -v rclone >/dev/null || { echo "缺少 rclone：brew install rclone" >&2; exit 1; }
PREFIX="${R2_PREFIX:-site}"
ALL="$(mktemp)"; MEDIA="$(mktemp)"; TEXT="$(mktemp)"
trap 'rm -f "$ALL" "$MEDIA" "$TEXT"' EXIT

node scripts/public-site.mjs r2-list "$@" > "$ALL"
grep -E '\.(mp3|mp4|jpg|webp|png)$' "$ALL" > "$MEDIA" || true
grep -vE '\.(mp3|mp4|jpg|webp|png)$' "$ALL" > "$TEXT" || true
echo "==> 文本 $(wc -l < "$TEXT") 个，媒体 $(wc -l < "$MEDIA") 个 → $R2_TARGET/$PREFIX"

# 文本会随课文修订而变：短缓存；录音按内容哈希命名：长缓存。
# 文件多而小（7 万余个），瓶颈是单文件往返，用高并发；重跑时 --fast-list 一次列出远端并跳过已上传的文件。
rclone copy . "$R2_TARGET/$PREFIX" --files-from "$TEXT" --transfers=96 --checkers=96 --fast-list \
  --header-upload "Cache-Control: public, max-age=60, must-revalidate" --progress
rclone copy . "$R2_TARGET/$PREFIX" --files-from "$MEDIA" --transfers=96 --checkers=96 --fast-list \
  --header-upload "Cache-Control: public, max-age=31536000" --progress
echo "完成。资源源地址：<R2 公共域名>/$PREFIX"
