#!/bin/bash
# Final PoC exports: H.264 MP4 (master web), VP9 WebM (web), Persian MP4, then the style frames.
set -euo pipefail
cd "$(dirname "$0")/.."
CH=~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell
O=(--browser-executable="$CH" --gl=angle --concurrency=6 --log=error)
npx remotion render src/index.ts PoC out/PAX-PoC-1080p.mp4 "${O[@]}" --codec=h264 --crf=15 --audio-codec=aac --audio-bitrate=320k
npx remotion render src/index.ts PoC out/PAX-PoC-1080p.webm "${O[@]}" --codec=vp9 --crf=28 --audio-codec=opus
npx remotion render src/index.ts PoC-fa out/PAX-PoC-fa-1080p.mp4 "${O[@]}" --codec=h264 --crf=15 --audio-codec=aac --audio-bitrate=320k
node scripts/frames.mjs PoC docs/frames
node scripts/frames.mjs PoC-fa out/frames-fa
ls -la out/*.mp4 out/*.webm
