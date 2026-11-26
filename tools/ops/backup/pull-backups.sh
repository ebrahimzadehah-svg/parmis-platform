#!/usr/bin/env bash
# On the owner's Mac: copy the encrypted backups from the host (PHASE3_PLAN 3.9, OA-2). They stay encrypted; nothing
# here can open them without the owner's private key. Keeps 30 days locally. Run by hand or daily (launchd).
#   tools/ops/backup/pull-backups.sh [destination folder, default ~/PAX-Backups]
set -euo pipefail
HOST="${PAX_SSH_HOST:-parmis-o2switch}"; DEST="${1:-$HOME/PAX-Backups}"; KEEP_DAYS=30
mkdir -p "$DEST"; chmod 700 "$DEST"
rsync -a --ignore-existing -e "ssh -o ConnectTimeout=20 -o BatchMode=yes" "$HOST:backups/pax/" "$DEST/" 2> >(grep -v -e 'post-quantum' -e 'store now' -e 'server may need' >&2)
find "$DEST" -name '*.paxbak' -mtime +"$KEEP_DAYS" -delete
echo "pulled: $(ls -1 "$DEST"/*.paxbak 2>/dev/null | wc -l | tr -d ' ') backups in $DEST, newest $(ls -1t "$DEST"/*.paxbak 2>/dev/null | head -1 | xargs -n1 basename 2>/dev/null)"
