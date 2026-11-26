#!/usr/bin/env bash
# Nightly encrypted backup on the host (PHASE3_PLAN 3.9, OA-2; ADR-012). Installed to ~/sites/<env>/bin/ by
# `tools/deploy/api-staging.sh backup install` and run by Cron. Contents: the main and audit databases (consistent dumps)
# and the environment files (they hold the field-encryption keys; without them encrypted fields cannot be read back).
# Encryption: a random 256-bit key per backup; data AES-256-CBC (PBKDF2), integrity HMAC-SHA-256 over the ciphertext;
# the random key wrapped with the owner's RSA-4096 public key (OAEP). Only the owner's private key, kept in the owner's
# password manager, opens a backup. Nothing readable stays on disk: the plain dump lives in a 700 folder and is deleted.
# Output: ~/backups/pax/<env>-YYYYmmdd-HHMM.paxbak (a tar of data.enc, key.enc, data.hmac, manifest.txt); kept 7 days.
set -euo pipefail
ENV_DIR="${1:-$HOME/sites/staging}"; NAME="$(basename "$ENV_DIR")"
PUB="$HOME/.pax/backup-public.pem"; OUT="$HOME/backups/pax"; KEEP_DAYS=7
log() { echo "$(date -u +%FT%TZ) $*" >> "$ENV_DIR/logs/backup.log"; }
[[ -f "$PUB" ]] || { log "skipped: no owner public key at $PUB"; exit 0; }
cd "$ENV_DIR"
get() { local v; v=$(grep -E "^$1=" .env.migrate 2>/dev/null | tail -1 | cut -d= -f2- || true); [[ -n "$v" ]] || v=$(grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true); printf '%s' "$v"; }
umask 077; mkdir -p "$OUT"
W=$(mktemp -d "$HOME/.bk.XXXXXX"); trap 'rm -rf "$W"' EXIT
H=$(get DB_HOST); printf '[client]\nuser=%s\npassword=%s\nhost=%s\n' "$(get DB_USER)" "$(get DB_PASSWORD)" "${H:-localhost}" > "$W/my.cnf"
mkdir "$W/plain"
mariadb-dump --defaults-extra-file="$W/my.cnf" --single-transaction --hex-blob --routines --triggers --no-tablespaces "$(get DB_NAME)" > "$W/plain/main.sql"
AUD=$(get AUDIT_DB_NAME); [[ -z "$AUD" ]] || mariadb-dump --defaults-extra-file="$W/my.cnf" --single-transaction --hex-blob --no-tablespaces "$AUD" > "$W/plain/audit.sql"
cp .env "$W/plain/env"; [[ -f .env.migrate ]] && cp .env.migrate "$W/plain/env.migrate"
tar -czf "$W/plain.tgz" -C "$W/plain" .
openssl rand -hex 32 > "$W/k"
openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -salt -pass "file:$W/k" -in "$W/plain.tgz" -out "$W/data.enc"
openssl dgst -sha256 -hmac "$(cat "$W/k")" -r "$W/data.enc" | cut -d' ' -f1 > "$W/data.hmac"
openssl pkeyutl -encrypt -pubin -inkey "$PUB" -pkeyopt rsa_padding_mode:oaep -in "$W/k" -out "$W/key.enc"
STAMP=$(date -u +%Y%m%d-%H%M)
printf 'pax backup\nenv %s\ncreated %s\nfiles main.sql audit.sql env env.migrate\nplain-bytes %s\nkey-fingerprint %s\n' \
  "$NAME" "$(date -u +%FT%TZ)" "$(stat -c %s "$W/plain.tgz")" "$(openssl pkey -pubin -in "$PUB" -outform DER | openssl dgst -sha256 -r | cut -c1-16)" > "$W/manifest.txt"
tar -cf "$OUT/$NAME-$STAMP.paxbak" -C "$W" data.enc key.enc data.hmac manifest.txt
find "$OUT" -name "$NAME-*.paxbak" -mtime +"$KEEP_DAYS" -delete
log "ok $NAME-$STAMP.paxbak $(stat -c %s "$OUT/$NAME-$STAMP.paxbak") bytes"
