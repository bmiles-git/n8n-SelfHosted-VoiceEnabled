#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup-directory>"
  echo "Example: $0 backups/2026-12-02-1430"
  exit 1
fi

SRC="$1"
if [[ ! -d "$SRC" ]]; then
  echo "Backup directory not found: $SRC"
  exit 1
fi

echo "=== Restoring from $SRC ==="
echo "This will overwrite current data. Press Ctrl-C to abort."
sleep 3

# Stop stack
docker compose down

# Restore Postgres dump (container must be started briefly or use volume)
if [[ -f "$SRC/postgres.sql" ]]; then
  echo "Restoring Postgres..."
  docker compose up -d postgres
  sleep 5
  docker exec -i postgres psql -U "${POSTGRES_USER:-n8n}" "${POSTGRES_DB:-n8n}" < "$SRC/postgres.sql" || true
  docker compose stop postgres
fi

# Restore volumes
for vol in n8n_data grafana_data caddy_data prometheus_data; do
  archive="$SRC/${vol}.tar.gz"
  if [[ -f "$archive" ]]; then
    echo "Restoring volume $vol..."
    docker volume create "$vol" >/dev/null
    docker run --rm -v "$vol":/data -v "$SRC":/backup alpine \
      sh -c "rm -rf /data/* && tar xzf /backup/${vol}.tar.gz -C /data"
  fi
done

# Restore configs
echo "Restoring configs..."
cp -a "$SRC/.env" "$SRC/Caddyfile" "$SRC/docker-compose.yml" . 2>/dev/null || true
mkdir -p config
cp -a "$SRC/config/"* config/ 2>/dev/null || true

echo "Restore finished. Start with: docker compose up -d"
