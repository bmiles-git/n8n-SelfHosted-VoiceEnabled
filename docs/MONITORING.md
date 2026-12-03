# Monitoring, Alerting & Troubleshooting

## What you already have

- **Prometheus** + node-exporter + cAdvisor + postgres-exporter
- **Grafana** with importable dashboards:
  - `grafana/voice-realtime.json`
  - `grafana/voice-cdr.json`
  - `grafana/host-backups.json`
- Structured JSON logs from the agent-tool (stdout)
- `backups/status.json` for last backup time
- Health endpoint: `GET /health` on the agent-tool

## Quick health checks

```bash
# All containers
docker compose ps

# Agent-tool
curl -s http://localhost:3000/health

# LiveKit
curl -s http://localhost:7880

# Recent agent-tool logs
docker compose logs --tail=50 webrtc-agent-tool

# Postgres
docker exec postgres pg_isready -U n8n
```

## Logs that matter

| Service | Command | What to look for |
|---------|---------|------------------|
| agent-tool | `docker compose logs -f webrtc-agent-tool` | `webhook_failed`, `startup_failed`, SIP errors |
| LiveKit | `docker compose logs -f livekit` | room create failures, TURN issues |
| livekit-sip | `docker compose logs -f livekit-sip` | trunk registration, INVITE failures |
| Coturn | `docker compose logs -f coturn` | allocation errors |
| n8n | `docker compose logs -f n8n` | workflow errors |
| Caddy | `docker compose logs -f caddy` | certificate or proxy errors |

All agent-tool logs are JSON, so you can filter easily:

```bash
docker compose logs webrtc-agent-tool | grep webhook_failed
```

## Simple alerting options

1. **Grafana alerting** (recommended)
   - Alert on backup older than 26 h
   - Alert on disk > 85 %
   - Alert on agent-tool container down
   - Alert on no successful webhook in X hours (if you expose a metric)

2. **n8n itself**
   - Cron workflow that hits `/health` and the backup status file
   - Send email/Telegram/Slack on failure

3. **Host-level**
   - `docker compose ps` in a cron + mail on non-zero

## Common issues & fixes

| Symptom | Likely cause | Check |
|---------|--------------|-------|
| Browser can’t connect | TURN/firewall/UDP ports | Coturn logs, UniFi rules, `LIVEKIT_UDP_*` |
| SIP call fails | Trunk credentials or SIP_TRUNK_ID | livekit-sip logs, `.env` |
| Webhook never arrives | Wrong URL or n8n webhook node inactive | agent-tool logs for `webhook_failed` |
| Dashboard 401 | API key missing/wrong | Browser localStorage or n8n credential |
| No CRM data | Postgres connection | `DATABASE_URL` and postgres logs |

## Useful one-liners

```bash
# Follow all voice-related logs
docker compose logs -f webrtc-agent-tool livekit livekit-sip coturn

# Last backup age
cat backups/status.json

# Disk space
df -h .
```

See also the Grafana dashboards and `docs/BACKUP.md`.
