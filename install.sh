#!/usr/bin/env bash
set -euo pipefail

echo "=== n8n-SelfHosted-VoiceEnabled installer ==="

if [[ ! -f .env ]]; then
  echo "Copying .env.example to .env"
  cp .env.example .env
  echo "Edit .env with your domain, SIP trunk, and any custom ports, then re-run."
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
echo "Done."
