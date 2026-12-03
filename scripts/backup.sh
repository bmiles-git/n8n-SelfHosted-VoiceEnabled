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

# 1. Postgres (n8n workflows + CRM)
if docker ps --format '{{.Names}}' | grep -q '^postgres$'; then
  echo "Dumping Postgres..."
  docker exec postgres pg_dump -U "${POSTGRES_USER:-n8n}" --clean --if-exists "${POSTGRES_DB:-n8n}" > "$DEST/postgres.sql"
else
  echo "WARNING: Postgres container not running"
fi

# 2. All named volumes that hold persistent state
VOLUMES=(n8n_data grafana_data caddy_data caddy_config prometheus_data)
for vol in "${VOLUMES[@]}"; do
  if docker volume inspect "$vol" >/dev/null 2>&1; then
    echo "Archiving volume $vol..."
    docker run --rm -v "$vol":/data -v "$DEST":/backup alpine \
      tar czf "/backup/${vol}.tar.gz" -C /data .
  else
    echo "Volume $vol not found (skipping)"
  fi
done

# 3. Host configs and secrets
echo "Copying host configs..."
mkdir -p "$DEST/config" "$DEST/host-files"
cp -a .env Caddyfile docker-compose.yml prometheus.yml "$DEST/host-files/" 2>/dev/null || true
cp -a config/. "$DEST/config/" 2>/dev/null || true
cp -a searxng "$DEST/" 2>/dev/null || true
cp -a grafana "$DEST/" 2>/dev/null || true
cp -a webrtc-agent-tool/src "$DEST/webrtc-agent-tool-src" 2>/dev/null || true

# 4. Manifest
cat > "$DEST/manifest.txt" <<EOF
Backup created: $(date -Iseconds)
Hostname: $(hostname)
Compose project: $(basename "$(pwd)")

Contents:
- postgres.sql          (n8n + CRM database)
- n8n_data.tar.gz
- grafana_data.tar.gz
- caddy_data.tar.gz
- caddy_config.tar.gz
- prometheus_data.tar.gz
- host-files/           (.env, Caddyfile, docker-compose.yml, prometheus.yml)
- config/               (livekit, coturn, sip)
- searxng/
- grafana/              (dashboard JSONs)
- webrtc-agent-tool-src/
EOF

# 5. Rotate
find "$BACKUP_DIR" -maxdepth 1 -type d -name '20*' -mtime +"$RETENTION" -exec rm -rf {} + 2>/dev/null || true

# 6. Status
cat > "$BACKUP_DIR/status.json" <<EOF
{
  "last_backup": "$(date -Iseconds)",
  "directory": "$STAMP",
  "retention_days": $RETENTION,
  "path": "$DEST"
}
EOF

echo ""
echo "Backup complete: $DEST"
ls -lh "$DEST"
echo ""
cat "$DEST/manifest.txt"
