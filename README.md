# n8n-SelfHosted-VoiceEnabled

**Self-contained** single-host Docker stack: n8n + Caddy + SearXNG + Postgres + Grafana + monitoring **plus** lightweight WebRTC/SIP voice for AI agents.

Designed for home users and small businesses.

## Overall Architecture

```mermaid
flowchart LR
  subgraph Proxy
    Caddy
  end
  subgraph Automation
    n8n
    Postgres
    Grafana
    SearXNG
  end
  subgraph Voice
    AgentTool[webrtc-agent-tool]
    LiveKit
    Coturn
    Redis
    SIP[livekit-sip]
  end
  Browser -->|WebRTC| Coturn
  Phone -->|SIP| SIP
  n8n -->|REST + webhooks| AgentTool
  AgentTool --> LiveKit
  LiveKit --> Coturn
  LiveKit --> Redis
  LiveKit --> SIP
  Caddy --> n8n
  Caddy --> AgentTool
  Caddy --> Grafana
```

## Key Flows

### Orchestrated click-to-call
```mermaid
sequenceDiagram
  participant Agent as n8n / Agent
  participant Tool as agent-tool
  participant Caller as Browser
  participant LK as LiveKit
  Agent->>Tool: POST /links (webhook)
  Tool->>LK: create room + token
  Tool-->>Agent: click-to-call URL
  Caller->>LK: join via URL
  LK->>Tool: webhook (joined)
  Tool->>Agent: forward event
  Agent->>Tool: CRM lookup / notes / route
```

### Direct personal queue
```mermaid
flowchart LR
  You[You already joined] -->|waiting in room| LiveKit
  Caller -->|clicks /me/link| LiveKit
  LiveKit -->|instant audio| You
```

## Features

- Full n8n automation environment (with SearXNG for Assistant)
- Caddy reverse proxy + TLS
- Grafana + Prometheus monitoring
- **Built-in agent dashboard** at the voice host root
  - Per-room chat history (text, URLs, files)
  - Inbound call card
  - BLF-style room status (including dedicated hold room)
  - Dial pad for outbound SIP
- WebRTC click-to-call links (short-lived, named, or direct `/me/link`)
- Inbound & outbound SIP
- Minimal CRM (contacts, calls, notes, email summaries)
- LiveKit webhook forwarding to n8n
- Configurable ports via `.env`
- Automated config generation + host-folder backups
- Simple API-key auth (store the key in n8n’s credential manager)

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
- **Voice agent dashboard** → `https://$VOICE_HOST:8443`
- Voice join links → generated from the dashboard

## Agent Dashboard

See [docs/DASHBOARD.md](docs/DASHBOARD.md) for the live features and the static sample.

## Backup & Restore

See [docs/BACKUP.md](docs/BACKUP.md).

## Monitoring & Troubleshooting

See [docs/MONITORING.md](docs/MONITORING.md).

## n8n Authentication

See [docs/N8N-AUTH.md](docs/N8N-AUTH.md).

## Grafana dashboards

Import from the [`grafana/`](grafana/) folder (Dashboards → New → Import).

## Docs

- [DESIGN.md](DESIGN.md) — how services talk, ports, flows
- [docs/DASHBOARD.md](docs/DASHBOARD.md) — agent web page
- [docs/SIP-TRUNK.md](docs/SIP-TRUNK.md) — SIP trunk setup
- [docs/N8N-AUTH.md](docs/N8N-AUTH.md) — API key in n8n credentials
- [docs/BACKUP.md](docs/BACKUP.md) — full backup & restore
- [docs/MONITORING.md](docs/MONITORING.md) — health, logs, alerting, troubleshooting
- [examples/](examples/) — n8n workflow sketches
- [grafana/](grafana/) — dashboards
- [ARCHITECTURE.md](ARCHITECTURE.md)

## Status

Self-contained prototype ready for testing.
