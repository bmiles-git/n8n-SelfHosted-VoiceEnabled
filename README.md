# n8n-SelfHosted-VoiceEnabled

Lightweight self-hosted voice tool for AI agents (WebRTC click-to-call + SIP).

Designed as an **agent tool** for n8n (or similar). Single-host Docker stack for home users and small businesses.

## Features (prototype)

- Create short-lived or named/persistent WebRTC click-to-call links
- Direct personal queue link (`/me/link`)
- Inbound & outbound SIP via ITSP trunk
- Minimal CRM: contacts, call history, notes, email interaction summaries
- Webhooks + REST lookup so agents can make decisions from history
- LiveKit webhook receiver that forwards events to n8n
- Configurable ports via `.env`
- Automated config generation + host-folder backups with rotation
- Structured JSON logging
- Grafana dashboards for real-time, CDR, and host/backup status

## Quick start

```bash
git clone https://github.com/bmiles-git/n8n-SelfHosted-VoiceEnabled.git
cd n8n-SelfHosted-VoiceEnabled
cp .env.example .env
# Edit .env (domain, SIP trunk, API keys, ports if needed)
chmod +x install.sh
./install.sh
docker compose up -d
```

## Docs

- [DESIGN.md](DESIGN.md) — how services talk, ports, flows
- [docs/SIP-TRUNK.md](docs/SIP-TRUNK.md) — create a SIP trunk and wire webhooks
- [examples/](examples/) — n8n workflow sketches
- [grafana/](grafana/) — importable dashboards (real-time, CDR, host & backups)
- [ARCHITECTURE.md](ARCHITECTURE.md) — additional notes

## Architecture

- `webrtc-agent-tool` — single front door for n8n (links, outbound calls, CRM, webhooks)
- `livekit-server` + `coturn` + `redis` + `livekit-sip`
- Existing n8n + Caddy + Postgres + Grafana can sit alongside

## Status

Core prototype implemented. Ready for end-to-end testing with a real ITSP trunk and n8n.
