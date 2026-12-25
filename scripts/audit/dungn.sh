#!/bin/bash
# Dựng các bản để soi: fast (mẫu, 120ms) slow (mẫu, 6 giây) off (chưa mở đặt hàng) http (bộ nối thật + máy chủ giả, mở đặt hàng). Dùng: scripts/audit/dungn.sh fast slow …
cd "$(dirname "$0")/../.." || exit 1; S=$PWD/.tmp/audit; mkdir -p "$S"
one() { case $1 in
  fast) VITE_DEV_MOCK_LATENCY_MS=120 npx vite build --mode order-preview --outDir $S/nd-fast --emptyOutDir --logLevel error ;;
  slow) VITE_DEV_MOCK_LATENCY_MS=6000 npx vite build --mode order-preview --outDir $S/nd-slow --emptyOutDir --logLevel error ;;
  off) VITE_DEV_MOCK_LATENCY_MS=120 npx vite build --mode dev-preview --outDir $S/nd-off --emptyOutDir --logLevel error ;;
  http) VITE_USE_DEV_MOCK=false VITE_ENABLE_ORDERS=true npx vite build --mode backend-preview --outDir $S/nd-http --emptyOutDir --logLevel error ;;
esac; echo "$1: $? $(ls -la $S/nd-$1/index.html | awk '{print $6,$7,$8}')"; }
for b in "$@"; do one $b & done; wait
