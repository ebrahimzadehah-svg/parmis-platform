#!/usr/bin/env bash
# Versioned deploy of the API to STAGING only (PHASE3_PLAN 3.0, ROADMAP section 7).
#
#   tools/deploy/api-staging.sh deploy     build, upload to releases/<id>, migrate, switch, restart, smoke test
#   tools/deploy/api-staging.sh rollback   point dist back to the previous release and restart
#   tools/deploy/api-staging.sh status     show current and available releases
#
# Layout on the host (Passenger app root ~/sites/staging/api, startup file dist/main.js):
#   releases/<id>/dist/   bundle of one release      releases/<id>/RELEASE   its id
#   dist -> releases/<id>/dist                         (switched atomically with mv -T)
# Secrets stay in ~/sites/staging/.env on the host; nothing secret is uploaded or printed.
# Record every run that changes the host in docs/ops/SERVER_CHANGELOG.md.
set -euo pipefail

HOST="${PAX_SSH_HOST:-parmis-o2switch}"
APP="sites/staging/api"
NODE_BIN="/opt/alt/alt-nodejs24/root/usr/bin/node"
HEALTH_URL="https://staging.pax-parmis.fr/api/v1/platform/health"
KEEP=5
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

remote() { ssh -o ConnectTimeout=15 -o BatchMode=yes "$HOST" "$@" 2> >(grep -v -e 'post-quantum' -e 'store now' -e 'server may need' >&2); }

smoke() {
  local want="$1" body
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    body="$(curl -fsS --max-time 10 "$HEALTH_URL" 2>/dev/null || true)"
    if [[ "$body" == *"\"release\":\"$want\""* && "$body" == "{\"ok\":true"* ]]; then echo "smoke ok: $body"; return 0; fi
    sleep 2
  done
  echo "smoke FAILED (wanted release $want): ${body:-no response}" >&2
  return 1
}

cmd_status() {
  remote "cd ~/$APP && echo current: \$(readlink dist || echo '(not a symlink)') && ls -1 releases 2>/dev/null | tail -n $KEEP"
}

cmd_deploy() {
  cd "$ROOT"
  if [[ -n "$(git status --porcelain)" ]]; then echo "working tree not clean: commit first" >&2; exit 1; fi
  local id; id="$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)"
  echo "release $id"
  npm run build -w @pax/api >/dev/null
  remote "mkdir -p ~/$APP/releases/$id"
  # Source maps stay local (the upload link is slow); JS is compressed in transit
  rsync -az --delete --exclude '*.map' -e "ssh -o ConnectTimeout=15 -o BatchMode=yes" apps/api/dist/ "$HOST:$APP/releases/$id/dist/"
  remote bash -s -- "$APP" "$id" "$NODE_BIN" "$KEEP" <<'REMOTE'
set -euo pipefail
APP="$1"; ID="$2"; NODE="$3"; KEEP="$4"
cd ~/"$APP"
echo "$ID" > "releases/$ID/RELEASE"
# First versioned deploy: keep the old plain dist/ as a release so rollback works
if [[ -d dist && ! -L dist ]]; then
  legacy="releases/legacy-$(date -u +%Y%m%d-%H%M%S)"; mkdir -p "$legacy"; mv dist "$legacy/dist"; echo legacy > "$legacy/RELEASE"
  ln -s "$legacy/dist" dist
fi
# Migrate with the new code before switching (migrations are forward-compatible)
( cd "releases/$ID" && UV_THREADPOOL_SIZE=2 "$NODE" --v8-pool-size=2 dist/migrate.js )
ln -sfn "releases/$ID/dist" dist.next && mv -T dist.next dist
mkdir -p tmp && touch tmp/restart.txt
# Keep the newest releases (never the current one)
current="$(readlink dist)"
ls -1dt releases/*/ | sed 's:/$::' | tail -n +"$((KEEP + 1))" | while read -r old; do
  [[ "$current" == "$old/dist" ]] || rm -rf "$old"
done
echo "switched to $ID"
REMOTE
  if ! smoke "$id"; then
    echo "rolling back" >&2
    cmd_rollback
    exit 1
  fi
}

cmd_rollback() {
  remote bash -s -- "$APP" <<'REMOTE'
set -euo pipefail
cd ~/"$1"
current="$(readlink dist)"
prev="$(ls -1dt releases/*/ | sed 's:/$::' | while read -r r; do [[ "$r/dist" != "$current" ]] && echo "$r" && break; done)"
if [[ -z "$prev" ]]; then echo "no previous release" >&2; exit 1; fi
ln -sfn "$prev/dist" dist.next && mv -T dist.next dist
touch tmp/restart.txt
echo "rolled back to $prev (migrations are not reverted: forward-only)"
REMOTE
}

case "${1:-}" in
  deploy) cmd_deploy ;;
  rollback) cmd_rollback ;;
  status) cmd_status ;;
  *) sed -n '2,12p' "$0"; exit 2 ;;
esac
