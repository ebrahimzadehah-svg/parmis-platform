#!/usr/bin/env bash
# Publish the public website build (apps/site/dist) to the STAGING web root ~/sites/staging/public.
#
#   tools/deploy/site-staging.sh dry   build, then list what would be uploaded or deleted (nothing changes on the host)
#   tools/deploy/site-staging.sh run   build, back up the host's site files, upload, add the film media, permissions, smoke test
#   tools/deploy/site-staging.sh preview NAME   build with PAX_PREVIEW_CONCEPTS=1 and publish /preview/NAME/ self-contained (its own
#                                      copy of /_astro, so later site releases never break it); /preview/ is behind the staging login
#
# Host-managed paths are never touched: api/ app/ app.prev/ preview/ .well-known/ cgi-bin/ .htaccess.
# media/ (product film, ADR-096) is only added to, never deleted: the videos are not in git (marketing/film/README.md),
# so a build from a checkout without them must not remove them from the host.
# Record every run in docs/ops/SERVER_CHANGELOG.md.
set -euo pipefail

HOST="${PAX_SSH_HOST:-parmis-o2switch}"
WEBROOT="sites/staging/public"
SITE_URL="https://staging.pax-parmis.fr"
SSH_OPTS="-o BatchMode=yes -o ConnectTimeout=20"
cd "$(dirname "$0")/../.."
export PATH="/usr/local/bin:$PATH"
EXCL=(--exclude /api/ --exclude /app/ --exclude /app.prev/ --exclude /preview/ --exclude /.well-known/ --exclude /cgi-bin/ --exclude /.htaccess --exclude /media/)

build() {
  ( cd apps/site && ASTRO_TELEMETRY_DISABLED=1 npx astro build >/dev/null && node scripts/csp.mjs )
  [[ -f apps/site/dist/en/index.html ]] || { echo "build missing apps/site/dist/en/index.html" >&2; exit 1; }
  echo "pages: $(find apps/site/dist -name index.html | wc -l | tr -d ' ')"
}

case "${1:-}" in
  dry)
    build
    rsync -azn --delete --itemize-changes "${EXCL[@]}" -e "ssh $SSH_OPTS" apps/site/dist/ "$HOST:$WEBROOT/" | grep -vE '^\.d' | sed -n '1,200p'
    echo "media to add:"; rsync -azn --itemize-changes --exclude .gitignore -e "ssh $SSH_OPTS" apps/site/dist/media/ "$HOST:$WEBROOT/media/" || true
    ;;
  run)
    build
    ts="$(date -u +%Y%m%d-%H%M%S)"
    ssh $SSH_OPTS "$HOST" "mkdir -p ~/backups && tar -czf ~/backups/site-public-$ts.tgz -C ~/sites/staging \
      --exclude=public/api --exclude=public/app --exclude=public/app.prev --exclude=public/preview --exclude=public/media public && echo backup: ~/backups/site-public-$ts.tgz"
    rsync -az --delete "${EXCL[@]}" -e "ssh $SSH_OPTS" apps/site/dist/ "$HOST:$WEBROOT/"
    if [[ -d apps/site/dist/media ]]; then
      rsync -az --exclude .gitignore -e "ssh $SSH_OPTS" apps/site/dist/media/ "$HOST:$WEBROOT/media/"
    fi
    ssh $SSH_OPTS "$HOST" "cd ~/$WEBROOT && find . -mindepth 1 \( -path ./api -o -path ./app -o -path ./app.prev -o -path ./preview -o -path ./.well-known -o -path ./cgi-bin \) -prune -o -type d -exec chmod 755 {} + -o -type f ! -name .htaccess -exec chmod 644 {} +"
    for p in /en/ /fa/ /fr/ /media/pax-film-poster.jpg; do
      printf '%-28s %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' "$SITE_URL$p")"
    done
    for f in pax-film-1080.webm pax-film-720.mp4; do
      printf '%-28s %s\n' "/media/$f" "$(curl -sI "$SITE_URL/media/$f" | tr -d '\r' | awk 'tolower($1)=="content-type:"{print $2} tolower($1)=="content-length:"{print $2}' | tr '\n' ' ')"
    done
    echo "release backup: ~/backups/site-public-$ts.tgz (rollback: tar -xzf it in ~/sites/staging)"
    ;;
  preview)
    name="${2:?preview name, e.g. experience}"
    ( cd apps/site && PAX_PREVIEW_CONCEPTS=1 ASTRO_TELEMETRY_DISABLED=1 npx astro build >/dev/null && node scripts/csp.mjs )
    [[ -d "apps/site/dist/preview/$name" ]] || { echo "no apps/site/dist/preview/$name" >&2; exit 1; }
    stage="$(mktemp -d)"; mkdir -p "$stage/$name"
    cp -R "apps/site/dist/preview/$name/." "$stage/$name/"
    cp -R apps/site/dist/_astro "$stage/$name/_astro"
    # point the preview at its own assets (HTML, CSS and JS)
    grep -rl '/_astro/' "$stage/$name" | while IFS= read -r f; do sed -i '' "s#/_astro/#/preview/$name/_astro/#g" "$f"; done
    rsync -az --delete -e "ssh $SSH_OPTS" "$stage/$name/" "$HOST:$WEBROOT/preview/$name/"
    ssh $SSH_OPTS "$HOST" "cd ~/$WEBROOT/preview/$name && find . -type d -exec chmod 755 {} + && find . -type f -exec chmod 644 {} +"
    rm -rf "$stage"
    printf '%-40s %s\n' "/preview/$name/en/ (no login)" "$(curl -s -o /dev/null -w '%{http_code}' "$SITE_URL/preview/$name/en/")"
    ;;
  *) sed -n '2,12p' "$0"; exit 1 ;;
esac
