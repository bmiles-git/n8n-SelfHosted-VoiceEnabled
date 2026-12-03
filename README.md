# n8n-SelfHosted-VoiceEnabled

**Self-contained** single-host Docker stack: n8n + Caddy + SearXNG + Postgres + Grafana + monitoring **plus** lightweight WebRTC/SIP voice for AI agents.

Designed for home users and small businesses.

## Features

- Full n8n automation environment (with SearXNG for Assistant)
- Caddy reverse proxy + TLS
- Grafana + Prometheus monitoring
- WebRTC click-to-call links (short-lived, named, or direct `/me/link`)
- Inbound & outbound SIP
- Minimal CRM (contacts, calls, notes, email summaries)
- LiveKit webhook forwarding to n8n
- Configurable ports via `.env`
- Automated config generation + host-folder backups

## Quick start

```bash
git clone https://github.com/bmiles-git/n8n-SelfHosted-VoiceEnabled.git
cd n8n-SelfHosted-VoiceEnabled
cp .env.example .env
# Edit .env — set domains, passwords, encryption key, SIP details
chmod +x install.sh
./install.sh
docker compose up -d
```

Then open:
- n8n → `https://$N8N_HOST:8443`
- Grafana → `https://$GRAFANA_HOST:8443`
- Voice join links → `https://$VOICE_HOST:8443`

## Grafana dashboards

Import from the [`grafana/`](grafana/) folder (Dashboards → New → Import).

## Docs

- [DESIGN.md](DESIGN.md) — how services talk, ports, flows
- [docs/SIP-TRUNK.md](docs/SIP-TRUNK.md) — SIP trunk setup
- [examples/](examples/) — n8n workflow sketches
- [grafana/](grafana/) — dashboards
- [ARCHITECTURE.md](ARCHITECTURE.md)

## Status

Self-contained prototype ready for testing.
