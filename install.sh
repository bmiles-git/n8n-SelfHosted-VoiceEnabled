#!/usr/bin/env bash
set -euo pipefail

echo "=== n8n-SelfHosted-VoiceEnabled installer ==="

# Optional: restore from a backup during install
# Usage: ./install.sh [path-to-backup-dir]
RESTORE_FROM="${1:-}"

if [[ -n "$RESTORE_FROM" ]]; then
  if [[ ! -d "$RESTORE_FROM" ]]; then
    echo "Backup directory not found: $RESTORE_FROM"
    exit 1
  fi
  echo "Restore requested from: $RESTORE_FROM"
  echo "This will overwrite configs and data. Continue? (y/N)"
  read -r confirm
  if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
    echo "Aborted."
    exit 0
  fi
  # Use the restore script
  ./scripts/restore.sh "$RESTORE_FROM"
  echo "Restore finished. You can now edit .env if needed and run: docker compose up -d"
  exit 0
fi

# Normal fresh install path
if [[ ! -f .env ]]; then
  echo "Copying .env.example to .env"
  cp .env.example .env
  echo "Edit .env with your domain, SIP trunk, passwords, and any custom ports, then re-run."
  exit 0
fi

# shellcheck disable=SC1091
set -a
source .env
set +a

mkdir -p config backups

echo "Generating configs from templates..."
envsubst < config/livekit.yaml.template > config/livekit.yaml
envsubst < config/turnserver.conf.template > config/turnserver.conf
envsubst < config/sip.yaml.template > config/sip.yaml

echo "Configs written to ./config/"
echo ""
echo "Next steps:"
echo "  1. Review ./config/*.yaml and ./config/turnserver.conf"
echo "  2. Open the firewall/UniFi ports listed in the README"
echo "  3. docker compose up -d"
echo ""
echo "Backup folder: ${BACKUP_DIR:-./backups}"
mkdir -p "${BACKUP_DIR:-./backups}"
echo ""
echo "To restore from a previous backup instead:"
echo "  ./install.sh /path/to/backups/2026-12-02-1430"
echo "Done."
