#!/usr/bin/env bash
# Open one encrypted PAX backup with the owner's private key (needed only for a restore). The key is read from a file the
# owner exports from the password manager for the moment of the restore, then deletes.
#   tools/ops/backup/decrypt-backup.sh <backup.paxbak> <private-key.pem> <output folder>
# Verifies the integrity code before decrypting; stops if it does not match.
set -euo pipefail
B="$1"; KEY="$2"; OUT="$3"
umask 077; W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
tar -xf "$B" -C "$W"
openssl pkeyutl -decrypt -inkey "$KEY" -pkeyopt rsa_padding_mode:oaep -in "$W/key.enc" -out "$W/k"
[[ "$(openssl dgst -sha256 -hmac "$(cat "$W/k")" -r "$W/data.enc" | cut -d' ' -f1)" == "$(cat "$W/data.hmac")" ]] || { echo "integrity check FAILED: not decrypting" >&2; exit 1; }
mkdir -p "$OUT"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass "file:$W/k" -in "$W/data.enc" | tar -xzf - -C "$OUT"
cat "$W/manifest.txt"; echo "decrypted into $OUT (contains secrets: keep it private, delete after the restore)"
