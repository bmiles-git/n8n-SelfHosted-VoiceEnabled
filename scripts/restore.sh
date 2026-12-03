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
if [[ -f "$SRC/manifest.txt" ]]; then
  echo "--- Manifest ---"
  cat "$SRC/manifest.txt"
  echo "----------------"
fi
echo "This will overwrite current data and configs. Press Ctrl-C to abort."
sleep 4

docker compose down || true

# Restore host files first
if [[ -d "$SRC/host-files" ]]; then
  echo "Restoring host configs..."
  cp -a "$SRC/host-files/." .
fi
if [[ -d "$SRC/config" ]]; then
  mkdir -p config
  cp -a "$SRC/config/." config/
fi
if [[ -d "$SRC/searxng" ]]; then
  cp -a "$SRC/searxng" .
fi

# Restore volumes
VOLUMES=(n8n_data grafana_data caddy_data caddy_config prometheus_data)
for vol in "${VOLUMES[@]}"; do
  archive="$SRC/${vol}.tar.gz"
  if [[ -f "$archive" ]]; then
    echo "Restoring volume $vol..."
    docker volume create "$vol" >/dev/null
    docker run --rm -v "$vol":/data -v "$SRC":/backup alpine \
      sh -c "rm -rf /data/* /data/..?* /data/.[!.]* 2>/dev/null; tar xzf /backup/${vol}.tar.gz -C /data"
  fi
done

# Restore Postgres
if [[ -f "$SRC/postgres.sql" ]]; then
  echo "Restoring Postgres (starting postgres temporarily)..."
  docker compose up -d postgres
  for i in {1..30}; do
    docker exec postgres pg_isready -U "${POSTGRES_USER:-n8n}" && break
    sleep 2
  done
  docker exec -i postgres psql -U "${POSTGRES_USER:-n8n}" -d "${POSTGRES_DB:-n8n}" < "$SRC/postgres.sql" || echo "Postgres restore had warnings (often normal)"
  docker compose stop postgres
fi

echo ""
echo "Restore finished."
echo "Start the stack with: docker compose up -d"
