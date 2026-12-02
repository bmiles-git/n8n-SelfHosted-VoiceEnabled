# Grafana Dashboards

Ready-to-import JSON dashboards for the voice stack.

## Dashboards

| File | Purpose |
|------|---------|
| `voice-realtime.json` | Active rooms, participants, recent logs |
| `voice-cdr.json` | Call history, volume, type breakdown (queries Postgres) |
| `host-backups.json` | Disk usage + backup status |

## How to use

1. In Grafana: **Dashboards → New → Import**.
2. Upload the JSON file (or paste its contents).
3. Select your Prometheus and Postgres datasources when prompted.
4. Adjust metric/job names if yours differ (e.g. `node_exporter`, container labels).

## Data sources expected

- **Prometheus** — node-exporter + LiveKit metrics (if enabled) + optional textfile for backup status
- **Postgres** — the same database used by the agent-tool (for CDR queries)

LiveKit can expose Prometheus metrics; enable them in `livekit.yaml` if you want the real-time panels to populate automatically.
