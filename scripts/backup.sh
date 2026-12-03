#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source .env 2>/dev/null || true

BACKUP_DIR=${BACKUP_DIR:-./backups}
RETENTION=${BACKUP_RETENTION_DAYS:-14}
STAMP=$(date +%F-%H%M)
DEST="$BACKUP_DIR/$STAMP"
mkdir -p "$DEST"

echo "=== Backup $STAMP ==="

# 1. Postgres (n8n + CRM data)
if docker ps --format '{{.Names}}' | grep -q '^postgres$'; then
  echo "Dumping Postgres..."
  docker exec postgres pg_dump -U "${POSTGRES_USER:-n8n}" "${POSTGRES_DB:-n8n}" > "$DEST/postgres.sql"
else
  echo "Postgres container not running"
fi

# 2. Named volumes that hold state
for vol in n8n_data grafana_data caddy_data prometheus_data; do
  if docker volume inspect "$vol" >/dev/null 2>&1; then
    echo "Archiving volume $vol..."
    docker run --rm -v "$vol":/data -v "$DEST":/backup alpine \
      tar czf "/backup/${vol}.tar.gz" -C /data .
  fi
done

# 3. Configs and secrets (host files)
echo "Copying configs..."
mkdir -p "$DEST/config"
cp -a .env Caddyfile docker-compose.yml "$DEST/" 2>/dev/null || true
cp -a config/* "$DEST/config/" 2>/dev/null || true
cp -a searxng "$DEST/" 2>/dev/null || true
cp -a grafana "$DEST/" 2>/dev/null || true

# 4. Rotate old backups
find "$BACKUP_DIR" -maxdepth 1 -type d -name '20*' -mtime +"$RETENTION" -exec rm -rf {} + 2>/dev/null || true

# 5. Status
cat > "$BACKUP_DIR/status.json" <<EOF
{
  "last_backup": "$(date -Iseconds)",
  "directory": "$STAMP",
  "retention_days": $RETENTION
}
EOF

echo "Backup complete: $DEST"
ls -lh "$DEST"
