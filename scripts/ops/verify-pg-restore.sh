#!/usr/bin/env bash
set -euo pipefail

# Read-only backup + restore verification drill against a disposable database.
# Usage:
#   SOURCE_DATABASE_URL="postgresql://..." TARGET_ADMIN_URL="postgresql://.../postgres" \
#     ./scripts/ops/verify-pg-restore.sh
#
# Never targets the source database for writes; always restores into a temporary DB
# and drops it on exit.

SOURCE_URL="${SOURCE_DATABASE_URL:-}"
ADMIN_URL="${TARGET_ADMIN_URL:-}"
if [ -z "$SOURCE_URL" ] || [ -z "$ADMIN_URL" ]; then
  echo "Usage: SOURCE_DATABASE_URL=... TARGET_ADMIN_URL=... $0" >&2
  exit 1
fi

TEMP_DB="nst_restore_drill_$(date -u +%Y%m%d%H%M%S)"
DUMP_FILE="$(mktemp -t nst-restore-drill.XXXXXX.dump)"
cleanup() {
  rm -f "$DUMP_FILE"
  psql "$ADMIN_URL" -v ON_ERROR_STOP=0 -c "DROP DATABASE IF EXISTS ${TEMP_DB};" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "1/4 Dumping source database to temporary file..."
pg_dump "$SOURCE_URL" -Fc --no-owner --no-acl -f "$DUMP_FILE"

echo "2/4 Creating disposable database ${TEMP_DB}..."
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${TEMP_DB};" >/dev/null

TARGET_URL="${ADMIN_URL%/*}/${TEMP_DB}"
echo "3/4 Restoring dump into ${TEMP_DB}..."
pg_restore --no-owner --no-acl -d "$TARGET_URL" "$DUMP_FILE"

echo "4/4 Verifying core table row counts..."
psql "$TARGET_URL" -v ON_ERROR_STOP=1 -c "
SELECT 'users' AS tbl, COUNT(*) AS rows FROM users
UNION ALL SELECT 'events', COUNT(*) FROM events
UNION ALL SELECT 'event_registrations', COUNT(*) FROM event_registrations
UNION ALL SELECT 'check_ins', COUNT(*) FROM check_ins;
"

echo "Restore drill PASSED (${TEMP_DB} will now be dropped)."

