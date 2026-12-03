# Backup & Restore

The stack is self-contained. These scripts cover all persistent state.

## What is backed up

| Item | Method |
|------|--------|
| Postgres (n8n workflows + CRM) | `pg_dump` |
| n8n data volume | tar of `n8n_data` |
| Grafana volume | tar of `grafana_data` |
| Caddy certificates/data | tar of `caddy_data` |
| Prometheus data | tar of `prometheus_data` |
| Configs | `.env`, `Caddyfile`, `config/`, `searxng/`, `grafana/` dashboards |

LiveKit, Coturn, Redis, and the agent-tool are stateless (or hold only ephemeral room state).

## Backup

```bash
chmod +x scripts/backup.sh
./scripts/backup.sh
```

Creates `backups/YYYY-MM-DD-HHMM/` with everything above and updates `backups/status.json`.

Retention is controlled by `BACKUP_RETENTION_DAYS` in `.env` (default 14).

## Restore

### During initial install
```bash
./install.sh /path/to/backups/2026-12-02-1430
```
The installer detects the argument, confirms, and runs the restore.

### Anytime later
```bash
chmod +x scripts/restore.sh
./scripts/restore.sh backups/2026-12-02-1430
```

- Stops the stack
- Restores Postgres + volumes + configs
- You then run `docker compose up -d`

## Automation

Add to cron or an n8n workflow:

```bash
0 2 * * * cd /path/to/n8n-SelfHosted-VoiceEnabled && ./scripts/backup.sh
```

## Grafana

The host-backups dashboard can read `backups/status.json` (via node-exporter textfile or a simple check) to show last successful backup.
