#!/usr/bin/env bash
# Sync local gitignored lesson JSONs and audio packs to Cloudflare R2 (or any S3-compatible bucket).
#
# Prerequisites (pick one):
#   Option A (rclone):  rclone config  -> configure remote named "r2"
#                       R2_TARGET="r2:wordscape-assets" ./scripts/sync_r2.sh
#   Option B (aws cli): R2_BUCKET="wordscape-assets" R2_ENDPOINT="https://<account_id>.r2.cloudflarestorage.com" ./scripts/sync_r2.sh
#
# After uploading, enable Public Development URL or Custom Domain on the R2 bucket and configure CORS:
#   AllowedOrigins: ["https://<your-user>.github.io", "http://127.0.0.1:5189"]
#   AllowedMethods: ["GET", "HEAD"]
#   AllowedHeaders: ["*"]

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LESSONS_DIR="$ROOT/public/data/lessons"
AUDIO_DIR="$ROOT/public/audio"

if [ ! -d "$LESSONS_DIR" ] && [ ! -d "$AUDIO_DIR" ]; then
  echo "Nothing to sync: neither $LESSONS_DIR nor $AUDIO_DIR exists." >&2
  exit 1
fi

if [ -n "${R2_TARGET:-}" ]; then
  command -v rclone >/dev/null 2>&1 || { echo "rclone not found in PATH" >&2; exit 1; }
  echo "==> Syncing via rclone to $R2_TARGET"
  if [ -d "$LESSONS_DIR" ]; then
    rclone sync "$LESSONS_DIR" "$R2_TARGET/data/lessons" \
      --transfers=16 --fast-list \
      --header-upload "Cache-Control: public, max-age=3600" \
      --progress
  fi
  if [ -d "$AUDIO_DIR" ]; then
    rclone sync "$AUDIO_DIR" "$R2_TARGET/audio" \
      --exclude ".manifest.json" \
      --transfers=24 --fast-list \
      --header-upload "Cache-Control: public, max-age=31536000, immutable" \
      --progress
  fi
  echo "Done! Paste your R2 public URL into Me -> 外置资源源 (R2 / CDN)."
  exit 0
fi

if [ -n "${R2_BUCKET:-}" ] && [ -n "${R2_ENDPOINT:-}" ]; then
  command -v aws >/dev/null 2>&1 || { echo "aws CLI not found in PATH" >&2; exit 1; }
  echo "==> Syncing via aws s3 sync to s3://$R2_BUCKET ($R2_ENDPOINT)"
  if [ -d "$LESSONS_DIR" ]; then
    aws s3 sync "$LESSONS_DIR" "s3://$R2_BUCKET/data/lessons" \
      --endpoint-url "$R2_ENDPOINT" \
      --cache-control "public, max-age=3600" \
      --delete
  fi
  if [ -d "$AUDIO_DIR" ]; then
    aws s3 sync "$AUDIO_DIR" "s3://$R2_BUCKET/audio" \
      --endpoint-url "$R2_ENDPOINT" \
      --exclude ".manifest.json" \
      --cache-control "public, max-age=31536000, immutable" \
      --delete
  fi
  echo "Done! Paste your R2 public URL into Me -> 外置资源源 (R2 / CDN)."
  exit 0
fi

cat <<'EOF'
Usage:
  # With rclone (recommended):
  R2_TARGET="r2:your-bucket-name" ./scripts/sync_r2.sh

  # Or with AWS CLI:
  R2_BUCKET="your-bucket-name" R2_ENDPOINT="https://<account_id>.r2.cloudflarestorage.com" ./scripts/sync_r2.sh
EOF
exit 1
