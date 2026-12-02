# n8n-SelfHosted-VoiceEnabled

Lightweight self-hosted voice tool for AI agents (WebRTC click-to-call + SIP).

Designed as an **agent tool** for n8n (or similar). Single-host Docker stack for home users and small businesses.

## Features (prototype)

- Create short-lived WebRTC click-to-call links
- Inbound & outbound SIP via ITSP trunk
- Minimal CRM: contacts, call history, notes, email interaction summaries
- Webhooks + REST lookup so agents can make decisions from history
- Configurable ports via `.env`
- Automated config generation + host-folder backups with rotation
- Structured JSON logging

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

## Architecture

- `webrtc-agent-tool` — single front door for n8n (links, outbound calls, CRM, webhooks)
- `livekit-server` + `coturn` + `redis` + `livekit-sip`
- Existing n8n + Caddy + Postgres + Grafana can sit alongside

**See [DESIGN.md](DESIGN.md)** for how the services talk to each other, the full port list, and the main data flows.

See `ARCHITECTURE.md` for additional notes.

## Status

Prototype scaffolding in progress.
