#!/bin/bash
# Đưa bản thử lên Zalo (Testing) rồi kiểm và tạo QR. Dùng: bash scripts/zalo/dua-len.sh "mô tả ngắn"
cd "$(dirname "$0")/../.." || exit 1; T=$PWD/.tmp/zalo; mkdir -p "$T"
[ -f .env ] || { echo "Chưa đăng nhập Zalo: xem docs/BAN_GIAO.md, mục Đưa bản mới lên Zalo"; exit 1; }
MOTA=${1:-"ban thu"}; export MOTA
timeout 170 script -qec 'stty cols 200 rows 120; npx zmp-cli deploy --testing --passive --mode order-preview --desc "$MOTA"' "$T/deploy.log" >/dev/null 2>&1; rc=$?
sach() { python3 -I -c "import re,sys;t=open(sys.argv[1],'rb').read().decode('utf8','replace');print(re.sub(r'\x1b\[[0-9;?]*[A-Za-z]','',t).replace('\r','\n'))" "$T/deploy.log"; }
V=$(sach | grep -oE 'Version: [0-9]+' | tail -1 | grep -oE '[0-9]+')
[ -n "$V" ] || { echo "Chưa lên được (mã $rc):"; sach | grep -v '^ *$' | grep -vi token | tail -8; exit 1; }
K=$(grep -oP '^ZMP_TOKEN=\K.*' .env | tr -d '"'); if [ -n "$K" ] && grep -rqF "$K" www; then echo "DỪNG: gói www có chứa mã đăng nhập"; exit 1; fi
echo "Đã lên bản $V"; node scripts/zalo/kiem-ban-thu.cjs "$V"; python3 scripts/zalo/tao-qr.py "$V" "$T/qr-ban-thu-$V.png"; echo "Tester dùng QR cố định docs/tester/qr-zalo.png, chỉ cần mở lại app. QR riêng của bản này (dự phòng): .tmp/zalo/qr-ban-thu-$V.png"
