#!/bin/bash
# chay.sh <out> <thiết bị,…> <nhóm,…>: chạy hàng đợi, tối đa 4 phiên một lúc
cd "$(dirname "$0")" || exit 1; T=$(cd ../.. && pwd)/.tmp/audit; mkdir -p "$T/logs"; export T; out=$1; IFS=, read -ra D <<< "$2"; IFS=, read -ra G <<< "$3"
for d in "${D[@]}"; do for g in "${G[@]}"; do echo "$d $g"; done; done | DPR=${DPR:-1} xargs -P 4 -L 1 bash -c 'timeout 170 node scenes39.cjs $0 $1 $T/'"$out"' > $T/logs/'"$out"'-$0-$1.log 2>&1'
echo XONG > $T/logs/$out-xong.txt
