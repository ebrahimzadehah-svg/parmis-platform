#!/usr/bin/env bash
# Versioned deploy of the API to STAGING only (PHASE3_PLAN 3.0, ROADMAP section 7).
#
#   tools/deploy/api-staging.sh deploy     build, upload to releases/<id>, migrate, switch, restart, smoke test
#   tools/deploy/api-staging.sh rollback   point dist to the release before the current one, restart, smoke test
#   tools/deploy/api-staging.sh release    deploy + web + readiness evidence of this commit + console (ADR-051 gate 7)
#   tools/deploy/api-staging.sh switch ID  point dist to release ID, restart, smoke test
#   tools/deploy/api-staging.sh status     show current and available releases
#   tools/deploy/api-staging.sh selftest   database isolation and privilege checks of the current release (runs after deploy too)
#   tools/deploy/api-staging.sh demo seed|reset   synthetic demo company for trying the web app (passwords stay on the host, mode 600)
#   tools/deploy/api-staging.sh demo owner EMAIL  administrator account for the owner in the demo company; a set-password link is e-mailed
#   tools/deploy/api-staging.sh console    point the Owner Console (admin.staging, ADR-028) to the current API release
#                                          (also done by deploy); same bundle, PAX_APP=console in ~/sites/admin-staging/.env
#   tools/deploy/api-staging.sh console-web   build apps/console and publish it at the root of admin.staging (the folder's .htaccess,
#                                          api/, .well-known/ and robots.txt stay; owner-IP rule kept)
#   tools/deploy/api-staging.sh demo owner-roles   safety officer and site manager roles for the owner in the demo company
#   tools/deploy/api-staging.sh demo ecosystem-correspondence   demo-epc: correspondence roles and a synthetic signatory (ADR-094)
#   tools/deploy/api-staging.sh demo ecosystem-payroll   demo-pay: small synthetic Iranian company for payroll, Aban 1405 locked (ADR-097)
#   tools/deploy/api-staging.sh demo release-beta MODULE...   business modules from coming soon to beta (catalogue checks apply)
#   tools/deploy/api-staging.sh demo catalogue-planned MODULE   a business module back to planned (the owner decides releases)
#   tools/deploy/api-staging.sh refdata ref.<dataset> FILE   a publisher's reference dataset into the library (E-2l; the file stays out of the repo)
#   tools/deploy/api-staging.sh refdata-find ref.<dataset> TABLE "WORDS"   read only: the best matches in one table
#   tools/deploy/api-staging.sh demo staff EMAIL [NAME]   console owner account; a setup link is e-mailed (address must be allowlisted)
#   tools/deploy/api-staging.sh backup install|key FILE|run|list   nightly encrypted backup (tools/ops/backup; OA-2)
#   tools/deploy/api-staging.sh design-review   build apps/design-review and publish it at /preview/app-design/ (owner IP only)
#   tools/deploy/api-staging.sh web        build apps/web and publish it to /app/ (same origin as /api; the folder keeps the
#                                          owner-IP restriction copied from /preview on the host, nothing of it is in the repository)
# Release ids are UTC timestamps, so name order is release order. The spike's plain dist/ was kept as
# releases/legacy-* but cannot start from there (it reads .env by a fixed relative path): never a rollback target.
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
# Staging asks for a password before anything (owner decision 1405/09/08, replaces the owner-IP rule): the local copy
# lives in ~/.pax/staging-curl.conf (mode 600, never in the repository); curl reads it with -K
STG_AUTH=(); [[ -f ~/.pax/staging-curl.conf ]] && STG_AUTH=(-K "$HOME/.pax/staging-curl.conf")

# One shared SSH connection for every command and copy of a run (DEF-039): the host's firewall blocks an address that
# opens too many new connections, and a release opened dozens. The socket lives in ~/.ssh (mode 700), 10 minutes idle.
SSH_OPTS="-o ConnectTimeout=15 -o BatchMode=yes -o ControlMaster=auto -o ControlPath=$HOME/.ssh/pax-%r@%h:%p -o ControlPersist=600"
remote() { ssh $SSH_OPTS "$HOST" "$@" 2> >(grep -v -e 'post-quantum' -e 'store now' -e 'server may need' >&2); }

smoke() {
  local want="$1" body
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    body="$(curl "${STG_AUTH[@]}" -fsS --max-time 10 "$HEALTH_URL" 2>/dev/null || true)"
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
  # The migrator refuses a migration whose name sorts before one already applied (DEF-109): every migration number that
  # the release on the server does not have must come after the newest it has (numbers, as module keys differ from file
  # names). Checked before anything is built or sent.
  local remote_nums local_nums newest bad
  remote_nums="$(remote "grep -o '\"[0-9]\{4\}_[a-z0-9_-]*\"' ~/$APP/dist/migrate.js 2>/dev/null | tr -d '\"' | cut -c1-4 | sort -u" || true)"
  if [[ -n "$remote_nums" ]]; then
    local_nums="$(ls apps/api/src/modules/*/migrations/ 2>/dev/null | grep -o '^[0-9]\{4\}' | sort -u)"
    newest="$(echo "$remote_nums" | tail -n 1)"
    bad="$(comm -23 <(echo "$local_nums") <(echo "$remote_nums") | awk -v n="$newest" '$0 < n')"
    if [[ -n "$bad" ]]; then echo "migration order: new migration numbers sort before $newest, already on the server; renumber: $bad" >&2; exit 1; fi
  fi
  npm run build -w @pax/api >/dev/null
  remote "mkdir -p ~/$APP/releases/$id"
  # Source maps stay local (the upload link is slow); JS is compressed in transit
  # Unchanged files (the 28 MB PDF engine, the fonts) are hard-linked from the current release, not uploaded again (ADR-094)
  local prev; prev="$(remote "readlink ~/$APP/dist 2>/dev/null | sed -n 's|.*releases/\\([^/]*\\)/dist.*|\\1|p'" || true)"
  local link=(); [[ -n "$prev" ]] && link=(--link-dest="../../$prev/dist")
  rsync -az --delete --exclude '*.map' ${link[@]+"${link[@]}"} -e "ssh $SSH_OPTS" apps/api/dist/ "$HOST:$APP/releases/$id/dist/"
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
cloudlinux-selector restart --json --interpreter nodejs --app-root "$APP" >/dev/null
# Keep the newest releases (never the current one)
current="$(readlink dist)"
ls -1 releases | grep -v '^legacy-' | sort -r | tail -n +"$((KEEP + 1))" | sed 's:^:releases/:' | while read -r old; do
  [[ "$current" == "$old/dist" ]] || rm -rf "$old"
done
echo "switched to $ID"
REMOTE
  if ! smoke "$id"; then
    echo "rolling back" >&2
    cmd_rollback || true
    exit 1
  fi
  cmd_console
  cmd_selftest
}

CONSOLE="sites/admin-staging/api"
CONSOLE_HEALTH="https://admin.staging.pax-parmis.fr/api/v1/platform/health"
cmd_console() {
  remote bash -s -- "$APP" "$CONSOLE" <<'REMOTE'
set -euo pipefail
APP="$1"; C="$2"
[[ -d ~/"$C" ]] || { echo "console: not installed, skipped"; exit 0; }
ID="$(basename "$(dirname "$(readlink ~/"$APP"/dist)")")"
cd ~/"$C"
# hard links: same files, no extra space; the release path makes the console read ~/sites/admin-staging/.env
[[ -d "releases/$ID" ]] || cp -al ~/"$APP/releases/$ID" "releases/$ID"
ln -sfn "releases/$ID/dist" dist.next && mv -T dist.next dist
touch tmp/restart.txt
cloudlinux-selector restart --json --interpreter nodejs --app-root "$C" >/dev/null
ls -1 releases | sort -r | tail -n +6 | while read -r old; do [[ "$old" == "$ID" ]] || rm -rf "releases/$old"; done
echo "$ID" > .switched-to
echo "console: switched to $ID"
REMOTE
  local want; want="$(remote "cat ~/$CONSOLE/.switched-to 2>/dev/null || true")"
  [[ -z "$want" ]] && return 0
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    body="$(curl "${STG_AUTH[@]}" -fsS --max-time 10 "$CONSOLE_HEALTH" 2>/dev/null || true)"
    if [[ "$body" == *"\"release\":\"$want\""* ]]; then echo "console smoke ok"; return 0; fi
    sleep 2
  done
  echo "console smoke FAILED: ${body:-no response}" >&2; return 1
}

cmd_switch() {
  local target="$1"
  remote bash -s -- "$APP" "$target" <<'REMOTE'
set -euo pipefail
APP="$1"; T="$2"
cd ~/"$APP"
current="$(basename "$(dirname "$(readlink dist)")")"
if [[ "$T" == "previous" ]]; then
  T="$(ls -1 releases | grep -v '^legacy-' | sort -r | awk -v c="$current" 'found { print; exit } $0 == c { found = 1 }')"
  [[ -n "$T" ]] || { echo "no release older than $current" >&2; exit 1; }
fi
[[ -d "releases/$T/dist" && "$T" != legacy-* ]] || { echo "release $T not found or not runnable" >&2; exit 1; }
ln -sfn "releases/$T/dist" dist.next && mv -T dist.next dist
touch tmp/restart.txt
cloudlinux-selector restart --json --interpreter nodejs --app-root "$APP" >/dev/null
echo "$T" > .switched-to
echo "switched from $current to $T (migrations are not reverted: forward-only)"
REMOTE
  smoke "$(remote "cat ~/$APP/.switched-to")"
}

cmd_rollback() { cmd_switch previous; }

cmd_selftest() {
  remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/selftest.js"
}

cmd_demo() {
  case "${1:-}" in
    seed|reset|smtp-check|experiment-fulltext|ecosystem|ecosystem-reset|ecosystem-roles|ecosystem-operations|ecosystem-correspondence|ecosystem-payroll|library-import|e2e-library-reset) remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js $1" ;;
    qa-reset) [[ -z "${2:-}" || "${2:-}" == "--new-passwords" ]] || { echo "usage: $0 demo qa-reset [--new-passwords]" >&2; exit 2; }
      remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js qa-reset ${2:-}" ;;
    owner) [[ "${2:-}" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "usage: $0 demo owner EMAIL" >&2; exit 2; }
      remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js owner '$2'" ;;
    staff) [[ "${2:-}" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "usage: $0 demo staff EMAIL [NAME]" >&2; exit 2; }
      local name="${3:-}"; [[ "$name" =~ ^[[:alpha:][:space:].\'-]*$ ]] || { echo "name: letters, spaces, dots, dashes only" >&2; exit 2; }
      remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js staff '$2' '$name'" ;;
    entitlements) remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js entitlements" ;;
    grant-module) [[ "${2:-}" =~ ^[a-z][a-z-]*$ ]] || { echo "usage: $0 demo grant-module MODULE" >&2; exit 2; }
      remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js grant-module $2" ;;
    companies) remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js companies" ;;
    owner-join) [[ "${2:-}" =~ ^demo-[a-z]+$ ]] || { echo "usage: $0 demo owner-join demo-<industry>" >&2; exit 2; }
      remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js owner-join $2" ;;
    owner-roles) remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js owner-roles" ;;
    release-beta) shift; for k in "$@"; do [[ -z "$k" ]] && continue; [[ "$k" =~ ^[a-z][a-z-]*$ ]] || { echo "usage: $0 demo release-beta MODULE..." >&2; exit 2; }; done
      remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js release-beta $*" ;;
    catalogue-planned) [[ "${2:-}" =~ ^[a-z][a-z-]*$ ]] || { echo "usage: $0 demo catalogue-planned MODULE" >&2; exit 2; }
      remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js catalogue-planned $2" ;;
    *) echo "usage: $0 demo seed|reset|ecosystem|ecosystem-reset|smtp-check|owner EMAIL|owner-roles|release-beta MODULE..." >&2; exit 2 ;;
  esac
}

# E-2l: a publisher's reference dataset (apps/api/src/refdata-sets.ts) into the PAX library, from its own file: copied
# beside the API (never under the public web folder, never into the repository), imported by the current release as a new
# published version (the same file again imports nothing), then removed from the host (its SHA-256 stays in the library).
cmd_refdata() {
  local key="${1:-}" file="${2:-}"
  [[ "$key" =~ ^ref\.[a-z0-9-]+$ && -f "$file" ]] || { echo "usage: $0 refdata ref.<dataset> FILE" >&2; exit 2; }
  local name; name="$(basename "$file")"
  [[ "$name" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "refdata: the file name has letters, digits, dot, dash and underscore only" >&2; exit 2; }
  remote "mkdir -p ~/$APP/refdata && chmod 700 ~/$APP/refdata"
  rsync -a -e "ssh $SSH_OPTS" "$file" "$HOST:$APP/refdata/$name"
  remote "cd ~/$APP && UV_THREADPOOL_SIZE=2 $NODE_BIN --v8-pool-size=2 dist/demo.js refdata-import '$key' 'refdata/$name'; s=\$?; rm -f 'refdata/$name'; exit \$s"
}

WEB="sites/staging/public/app"
cmd_web() {
  cd "$ROOT"
  npm run build -w @pax/web >/dev/null
  remote bash -s -- "$WEB" <<'REMOTE'
set -euo pipefail
W="$1"; PUB="$(dirname "$W")"
mkdir -p ~/"$W.next"
# Access stays as restricted as /preview (owner IP); the rules file is copied on the host, never uploaded
if [[ -f ~/"$W/.htaccess" ]]; then cp ~/"$W/.htaccess" ~/"$W.next/.htaccess"; else cp ~/"$PUB/preview/.htaccess" ~/"$W.next/.htaccess"; fi
REMOTE
  rsync -az --delete --exclude '.htaccess' -e "ssh $SSH_OPTS" apps/web/dist/ "$HOST:$WEB.next/"
  remote bash -s -- "$WEB" <<'REMOTE'
set -euo pipefail
W="$1"
cd ~/"$(dirname "$W")"; b="$(basename "$W")"
grep -qE 'Require (ip|valid-user|user [A-Za-z0-9])' "$b.next/.htaccess" || { echo "access rule missing: not publishing" >&2; exit 1; }
rm -rf "$b.prev"; [[ -d "$b" ]] && mv "$b" "$b.prev"; mv "$b.next" "$b"
echo "web published to /app/ (previous copy in $b.prev)"
REMOTE
  curl "${STG_AUTH[@]}" -fsS -o /dev/null -w 'web: /app/ answers %{http_code}\n' --max-time 10 "https://staging.pax-parmis.fr/app/" || true
}

# Design review 2 (docs/design/DESIGN_REVIEW.md): apps/design-review at /preview/app-design/ (owner IP only, inherited from
# /preview/.htaccess). Two entry folders a/ and b/ open the same build on alternative A or B.
DESIGN_DIR="sites/staging/public/preview/app-design"
cmd_design_review() {
  cd "$ROOT"
  npm run build -w @pax/design-review >/dev/null
  mkdir -p apps/design-review/dist/a apps/design-review/dist/b
  for x in a b; do printf '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>PAX design %s</title><script>location.replace("../#/%s/home")</script>' "$x" "$x" > "apps/design-review/dist/$x/index.html"; done
  remote bash -s -- "$DESIGN_DIR" <<'REMOTE'
set -euo pipefail
D=~/"$1"
grep -qE 'Require (ip|valid-user|user [A-Za-z0-9])' "$(dirname "$D")/.htaccess" || { echo "access rule missing on /preview: not publishing" >&2; exit 1; }
mkdir -p "$D"
REMOTE
  rsync -az --delete -e "ssh $SSH_OPTS" apps/design-review/dist/ "$HOST:$DESIGN_DIR/"
  curl "${STG_AUTH[@]}" -sS -o /dev/null -w 'design-review: /preview/app-design/ answers %{http_code} (401 without the staging password is expected)\n' --max-time 10 "https://staging.pax-parmis.fr/preview/app-design/" || true
}

CONSOLE_PUB="sites/admin-staging/public"
# one release of staging with its evidence (ADR-051 gate 7): the API (migrations and selftest), the web app, the
# readiness evidence of this exact commit (all tests and the selftest), then the console that publishes it
cmd_release() {
  cd "$ROOT"
  [[ -z "$(git status --porcelain)" ]] || { echo "release: commit first (the evidence names a commit)" >&2; exit 1; }
  # DEF-074: CI's first gate is the typecheck (vitest does not check types); a commit that fails it is not deployed
  local tc; if ! tc="$(npm run typecheck 2>&1)"; then grep -E 'error TS' <<<"$tc" | head -20 >&2; echo "release: typecheck failed; nothing deployed" >&2; exit 1; fi
  echo "release: typecheck passes"
  # DEF-079: the typecheck does not cover tests/; a browser-test file that does not load would only show at the end, as "no tests found"
  local c pl; for c in e2e e2e-local e2e-console; do
    if ! pl="$(npx playwright test --list -c "tests/$c/playwright.config.ts" 2>&1)"; then grep -E 'Error' <<<"$pl" | head -5 >&2; echo "release: tests/$c does not load; nothing deployed" >&2; exit 1; fi
  done
  echo "release: browser test files load"
  cmd_deploy
  cmd_web
  node tools/qa/readiness.mjs --selftest
  cmd_console_web
  check_main_domain
}

# DEF-019 regression: the main domain never lists its folder (Options -Indexes in ~/public_html/.htaccess)
check_main_domain() {
  local body; body="$(curl -sS --max-time 10 https://pax-parmis.fr/ 2>/dev/null || true)"
  if grep -q 'Index of' <<<"$body"; then echo "main domain: FOLDER LISTING IS SHOWN (DEF-019)" >&2; exit 1; fi
  echo "main domain: no folder listing"
}

cmd_console_web() {
  cd "$ROOT"
  npm run build -w @pax/console >/dev/null
  # the folder's own CSP header (from the placeholder page) would block the app's scripts: keep only frame-ancestors there;
  # the app's policy is the <meta> tag of its build (tools/csp). A dated copy of the rules file stays on the host.
  remote bash -s -- "$CONSOLE_PUB" <<'REMOTE'
set -euo pipefail
P=~/"$1"
grep -qE 'Require (ip|valid-user|user [A-Za-z0-9])' "$P/.htaccess" || { echo "access rule missing: not publishing" >&2; exit 1; }
if grep -q "default-src 'none'; style-src 'unsafe-inline'" "$P/.htaccess"; then
  cp "$P/.htaccess" "$P/../htaccess.bak-$(date +%Y%m%d-%H%M%S)"
  sed -i "s|Header always set Content-Security-Policy \"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'\"|Header always set Content-Security-Policy \"frame-ancestors 'none'\"|" "$P/.htaccess"
  echo "console-web: folder CSP reduced to frame-ancestors (app CSP in its meta tag)"
fi
mkdir -p "$P/assets"
REMOTE
  rsync -az -e "ssh $SSH_OPTS" apps/console/dist/assets/ "$HOST:$CONSOLE_PUB/assets/"
  rsync -az -e "ssh $SSH_OPTS" apps/console/dist/index.html "$HOST:$CONSOLE_PUB/index.html"
  rsync -az --delete -e "ssh $SSH_OPTS" apps/console/dist/assets/ "$HOST:$CONSOLE_PUB/assets/"
  # the readiness evidence of tools/qa/readiness.mjs (ADR-051 gate 7), when it was generated before publishing
  if [[ -f apps/console/dist/qa/readiness.json ]]; then
    remote "mkdir -p ~/$CONSOLE_PUB/qa/runs"
    rsync -az -e "ssh $SSH_OPTS" apps/console/dist/qa/readiness.json "$HOST:$CONSOLE_PUB/qa/readiness.json"
    # every published evidence is kept (qa/runs) and listed, newest first, in qa/history.json (the console shows it)
    local stamp; stamp=$(node -e "const e=require('./apps/console/dist/qa/readiness.json');process.stdout.write(e.generatedAt.replace(/[:.]/g,'-')+'-'+e.commit)")
    rsync -az -e "ssh $SSH_OPTS" apps/console/dist/qa/readiness.json "$HOST:$CONSOLE_PUB/qa/runs/$stamp.json"
    remote "cd ~/$CONSOLE_PUB/qa && $NODE_BIN -e '
      const fs=require(\"fs\"); const files=fs.readdirSync(\"runs\").filter((f)=>f.endsWith(\".json\")).sort().reverse().slice(0,60);
      const sum=(c)=>c?{passed:c.passed,total:c.total}:null;
      const runs=files.map((f)=>{const e=JSON.parse(fs.readFileSync(\"runs/\"+f,\"utf8\"));return {file:f,generatedAt:e.generatedAt,commit:e.commit,dirty:e.dirty,unit:sum(e.unit),browser:e.browser.map((b)=>({label:b.label,passed:b.passed,total:b.total})),selftest:sum(e.selftest),defectsOpen:e.defects.open,gatesMet:e.gates.filter((g)=>g.status===\"met\").length,gates:e.gates.length};});
      fs.writeFileSync(\"history.json\",JSON.stringify({runs},null,1));'"
    curl "${STG_AUTH[@]}" -fsS -o /dev/null -w 'console-web: readiness evidence answers %{http_code}\n' --max-time 10 "https://admin.staging.pax-parmis.fr/qa/readiness.json" || true
    curl "${STG_AUTH[@]}" -fsS -o /dev/null -w 'console-web: evidence history answers %{http_code}\n' --max-time 10 "https://admin.staging.pax-parmis.fr/qa/history.json" || true
  else
    echo "console-web: no readiness evidence in this build (run: npm run qa:readiness)"
  fi
  curl "${STG_AUTH[@]}" -fsS -o /dev/null -w 'console-web: / answers %{http_code}\n' --max-time 10 "https://admin.staging.pax-parmis.fr/" || true
}

cmd_backup() {
  case "${1:-}" in
    install)
      scp -q -o ConnectTimeout=15 -o BatchMode=yes "$ROOT/tools/ops/backup/pax-backup.sh" "$HOST:sites/staging/bin/pax-backup.sh.new" 2>/dev/null || { remote "mkdir -p ~/sites/staging/bin"; scp -q -o BatchMode=yes "$ROOT/tools/ops/backup/pax-backup.sh" "$HOST:sites/staging/bin/pax-backup.sh.new"; }
      remote bash -s <<'REMOTE'
set -euo pipefail
cd ~/sites/staging/bin && mv pax-backup.sh.new pax-backup.sh && chmod 700 pax-backup.sh
LINE='30 2 * * * $HOME/sites/staging/bin/pax-backup.sh $HOME/sites/staging >/dev/null 2>&1 # pax-staging-backup'
if ! crontab -l 2>/dev/null | grep -q 'pax-staging-backup'; then
  crontab -l > ~/sites/staging/crontab.bak-$(date +%Y%m%d-%H%M%S)
  { crontab -l; echo "$LINE"; } > ~/sites/staging/crontab.new && crontab ~/sites/staging/crontab.new && rm ~/sites/staging/crontab.new
  echo "backup: nightly line added (02:30 server time)"
else echo "backup: script updated; Cron line already present"; fi
REMOTE
      ;;
    key)
      [[ -f "${2:-}" ]] || { echo "usage: $0 backup key PUBLIC-KEY.pem" >&2; exit 2; }
      grep -q 'BEGIN PUBLIC KEY' "$2" && ! grep -q 'PRIVATE' "$2" || { echo "not a public key file: refusing" >&2; exit 2; }
      remote "mkdir -p ~/.pax && chmod 700 ~/.pax"
      scp -q -o BatchMode=yes "$2" "$HOST:.pax/backup-public.pem" 2>/dev/null
      remote "chmod 644 ~/.pax/backup-public.pem && openssl pkey -pubin -in ~/.pax/backup-public.pem -noout -text | head -1"
      ;;
    run) remote "~/sites/staging/bin/pax-backup.sh ~/sites/staging && tail -n 1 ~/sites/staging/logs/backup.log" ;;
    list) remote "ls -l ~/backups/pax/ 2>/dev/null; tail -n 3 ~/sites/staging/logs/backup.log 2>/dev/null" ;;
    *) echo "usage: $0 backup install|key FILE|run|list" >&2; exit 2 ;;
  esac
}

case "${1:-}" in
  deploy) cmd_deploy ;;
  rollback) cmd_rollback ;;
  switch) [[ -n "${2:-}" ]] || { echo "usage: $0 switch <release-id>" >&2; exit 2; }; cmd_switch "$2" ;;
  status) cmd_status ;;
  selftest) cmd_selftest ;;
  demo) cmd_demo "${2:-}" "${3:-}" "${4:-}" ;;
  refdata) cmd_refdata "${2:-}" "${3:-}" ;;
  refdata-find) [[ "${2:-}" =~ ^ref\.[a-z0-9-]+$ && "${3:-}" =~ ^[a-z-]+$ && "${4:-}" =~ ^[A-Za-z0-9\ -]+$ ]] || { echo "usage: $0 refdata-find ref.<dataset> TABLE WORDS" >&2; exit 2; }
    remote "cd ~/$APP && $NODE_BIN dist/demo.js refdata-find '$2' '$3' '$4'" ;;
  console-web) cmd_console_web ;;
  release) cmd_release ;;
  check-main-domain) check_main_domain ;;
  web) cmd_web ;;
  design-review) cmd_design_review ;;
  console) cmd_console ;;
  backup) cmd_backup "${2:-}" "${3:-}" ;;
  *) sed -n '2,25p' "$0"; exit 2 ;;
esac
