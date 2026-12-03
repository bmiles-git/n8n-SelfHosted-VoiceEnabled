# Backup & Restore

The stack is self-contained. These scripts cover all persistent state needed to move or recover the system.

## What is in a backup directory

```
backups/2026-12-02-1430/
├── manifest.txt
├── postgres.sql              # n8n workflows + CRM
├── n8n_data.tar.gz
├── grafana_data.tar.gz
├── caddy_data.tar.gz
├── caddy_config.tar.gz
├── prometheus_data.tar.gz
├── host-files/
│   ├── .env
│   ├── Caddyfile
│   ├── docker-compose.yml
│   └── prometheus.yml
├── config/                   # livekit.yaml, turnserver.conf, sip.yaml
├── searxng/
├── grafana/                  # dashboard JSONs
└── webrtc-agent-tool-src/    # current agent-tool source (optional)
```

LiveKit, Coturn, Redis, and the running agent-tool container are stateless.

## Backup

```bash
chmod +x scripts/backup.sh
./scripts/backup.sh
```

## Restore

### During install
```bash
./install.sh backups/2026-12-02-1430
```

### Later
```bash
./scripts/restore.sh backups/2026-12-02-1430
docker compose up -d
```

## Automation

```bash
0 2 * * * cd /path/to/n8n-SelfHosted-VoiceEnabled && ./scripts/backup.sh
```

Retention: `BACKUP_RETENTION_DAYS` in `.env` (default 14).
