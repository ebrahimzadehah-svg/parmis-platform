#!/usr/bin/env bash
# Restore drill on STAGING (SECURITY_ARCHITECTURE ST-17; PHASE3_PLAN 3.9). Monthly, and after any change to backups.
#   1. dump the staging main and audit databases (consistent snapshot, binary-safe) with the migrate user
#   2. create a temporary database <prefix>_stgdrill, restore the main dump into it
#   3. compare every table: row count and CHECKSUM TABLE must be equal
#   4. delete the temporary database and the dumps; print the timings
# The live databases are only read. Credentials stay on the host (a 600 defaults file, removed at the end).
set -euo pipefail
HOST="${PAX_SSH_HOST:-parmis-o2switch}"
ssh -o ConnectTimeout=15 -o BatchMode=yes "$HOST" bash -s <<'REMOTE' 2> >(grep -v -e 'post-quantum' -e 'store now' -e 'server may need' >&2)
set -euo pipefail
cd ~/sites/staging
# a value from .env.migrate, else from .env (the migrate file holds only the migrate user's credentials)
get() { local v; v=$(grep -E "^$1=" .env.migrate 2>/dev/null | tail -1 | cut -d= -f2- || true); [[ -n "$v" ]] || v=$(grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true); printf '%s' "$v"; }
DB=$(get DB_NAME)
AUD=$(get AUDIT_DB_NAME)
USR=$(get DB_USER)
PREFIX="${DB%%_*}"; DRILL="${PREFIX}_stgdrill"
W=$(mktemp -d ~/drill.XXXXXX); chmod 700 "$W"
CNF="$W/my.cnf"; umask 077
H=$(get DB_HOST); printf '[client]\nuser=%s\npassword=%s\nhost=%s\n' "$USR" "$(get DB_PASSWORD)" "${H:-localhost}" > "$CNF"
cleanup() { uapi Mysql delete_database name="$DRILL" >/dev/null 2>&1 || true; rm -rf "$W"; }
trap cleanup EXIT
t0=$(date +%s)
mariadb-dump --defaults-extra-file="$CNF" --single-transaction --hex-blob --routines --triggers --no-tablespaces "$DB" > "$W/main.sql"
[[ -n "$AUD" ]] && mariadb-dump --defaults-extra-file="$CNF" --single-transaction --hex-blob --no-tablespaces "$AUD" > "$W/audit.sql"
t1=$(date +%s)
uapi Mysql create_database name="$DRILL" >/dev/null
uapi Mysql set_privileges_on_database user="$USR" database="$DRILL" privileges='ALL PRIVILEGES' >/dev/null
mariadb --defaults-extra-file="$CNF" "$DRILL" < "$W/main.sql"
t2=$(date +%s)
tables=$(mariadb --defaults-extra-file="$CNF" -N -e "SELECT table_name FROM information_schema.tables WHERE table_schema='$DB' AND table_type='BASE TABLE' ORDER BY table_name")
n=0; bad=0; rows=0
for t in $tables; do
  a=$(mariadb --defaults-extra-file="$CNF" -N -e "SELECT COUNT(*) FROM \`$DB\`.\`$t\`; CHECKSUM TABLE \`$DB\`.\`$t\`" | awk 'NR==1{c=$1} NR==2{print c, $2}')
  b=$(mariadb --defaults-extra-file="$CNF" -N -e "SELECT COUNT(*) FROM \`$DRILL\`.\`$t\`; CHECKSUM TABLE \`$DRILL\`.\`$t\`" | awk 'NR==1{c=$1} NR==2{print c, $2}')
  n=$((n+1)); rows=$((rows + ${a%% *}))
  [[ "$a" == "$b" ]] || { bad=$((bad+1)); echo "MISMATCH $t: live $a, restored $b"; }
done
echo "drill: $n tables, $rows rows compared, $bad mismatches"
echo "drill: dump $(du -h "$W/main.sql" | cut -f1) main$( [[ -f "$W/audit.sql" ]] && echo " + $(du -h "$W/audit.sql" | cut -f1) audit") in $((t1-t0)) s; restore in $((t2-t1)) s"
[[ $bad -eq 0 ]] && echo "drill: PASS (temporary database and dumps removed)" || { echo "drill: FAIL"; exit 1; }
REMOTE
