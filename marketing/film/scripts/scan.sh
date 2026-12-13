#!/bin/bash
# Contact scan of a composition: scripts/scan.sh Film <step-frames> [start] [end] → out/scan/index.html
set -e; cd "$(dirname "$0")/.."
comp=$1; step=${2:-30}; start=${3:-0}; end=${4:-1439}
rm -rf out/scan && mkdir -p out/scan
node scripts/render.mjs stills $comp 0.25 $(seq $start $step $end) >/dev/null
mv out/$comp-*.png out/scan/
python3 - "$comp" <<'PY'
import os, sys
fs = sorted(f for f in os.listdir('out/scan') if f.endswith('.png'))
cells = ''.join(f'<div style="position:relative"><img src="{f}" style="width:100%;display:block"><span style="position:absolute;left:4px;top:2px;color:#ff0;font:12px monospace">{int(f.split("-")[-1][:4])/30:.1f}s · b{int(f.split("-")[-1][:4])/15:.1f}</span></div>' for f in fs)
open('out/scan/index.html', 'w').write(f'<html><body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(6,1fr);gap:4px">{cells}</body></html>')
print(len(fs), 'frames')
PY
