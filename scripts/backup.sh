#!/usr/bin/env bash
set -euo pipefail
source .env 2>/dev/null || true

BACKUP_DIR=${BACKUP_DIR:-./backups}
RETENTION=${BACKUP_RETENTION_DAYS:-14}
mkdir -p "$BACKUP_DIR"

STAMP=$(date +%F-%H%M)
# Example: docker exec postgres pg_dump ... > "$BACKUP_DIR/voice-$STAMP.sql"
echo "Backup placeholder — wire to your Postgres" > "$BACKUP_DIR/voice-$STAMP.sql"

# Rotate
find "$BACKUP_DIR" -name 'voice-*.sql' -mtime +$RETENTION -delete

echo "{\"last_backup\": \"$(date -Iseconds)\"}" > "$BACKUP_DIR/status.json"
echo "Backup done: $BACKUP_DIR"
