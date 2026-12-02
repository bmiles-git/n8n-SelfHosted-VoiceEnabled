#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source .env 2>/dev/null || true

BACKUP_DIR=${BACKUP_DIR:-./backups}
RETENTION=${BACKUP_RETENTION_DAYS:-14}
mkdir -p "$BACKUP_DIR"

STAMP=$(date +%F-%H%M)
OUT="$BACKUP_DIR/voice-$STAMP.sql"

# Adjust container name / user / db to match your Postgres
if docker ps --format '{{.Names}}' | grep -q postgres; then
  docker exec postgres pg_dump -U "${POSTGRES_USER:-voice}" "${POSTGRES_DB:-voice}" > "$OUT" || echo "-- dump failed" > "$OUT"
else
  echo "-- no postgres container found" > "$OUT"
fi

# Rotate by age
find "$BACKUP_DIR" -name 'voice-*.sql' -mtime +"$RETENTION" -delete 2>/dev/null || true

# Status file for Grafana / dashboard
cat > "$BACKUP_DIR/status.json" <<EOF
{
  "last_backup": "$(date -Iseconds)",
  "file": "$(basename "$OUT")",
  "retention_days": $RETENTION
}
EOF

echo "Backup written to $OUT"
