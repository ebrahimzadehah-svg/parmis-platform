#!/bin/bash
# Style frames of the film for the storyboard and the preview page (full HD) → docs/frames-film/
set -e; cd "$(dirname "$0")/.."
mkdir -p docs/frames-film
declare -a N=(01-logo 02-engineering 03-transmittal 04-procurement 04b-route 05-pc 06-field 07-hire 08-voucher 09-core 10-lockup)
declare -a F=(96 297 437 642 686 999 1094 1250 1342 1665 2000)
node scripts/render.mjs stills Film 1 "${F[@]}" >/dev/null
for i in "${!N[@]}"; do mv "out/Film-$(printf %04d ${F[$i]}).png" "docs/frames-film/${N[$i]}.png"; done
ls docs/frames-film | wc -l
