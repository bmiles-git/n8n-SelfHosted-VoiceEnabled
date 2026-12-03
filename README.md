# n8n-SelfHosted-VoiceEnabled

**Self-contained** single-host Docker stack: n8n + Caddy + SearXNG + Postgres + Grafana + monitoring **plus** lightweight voice for AI agents.

Designed for home users and small businesses.

## Model

- **User side is always WebRTC.** One dashboard, one set of controls.
- **SIP is backend only.** Used when the other end is a real phone number.
- **Bridge room** is the first hop for inbound and for PSTN outbound. It rings the UI (and optionally a cell), then the user joins via WebRTC.
- Multiple call paths per user so one call does not block the next.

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

### Bridge inbound
```mermaid
sequenceDiagram
  participant Phone as SIP / Phone
  participant Tool as agent-tool
  participant UI as Dashboard
  Phone->>Tool: inbound
  Tool->>Tool: create bridge room
  Tool->>UI: ring
  Tool->>Phone: optional cell ring
  UI->>Tool: answer
  UI->>Tool: join bridge via WebRTC
```

### PSTN outbound
```mermaid
sequenceDiagram
  participant UI as Dashboard
  participant Tool as agent-tool
  participant SIP as livekit-sip
  UI->>Tool: dial number
  Tool->>Tool: create bridge room
  Tool->>SIP: add SIP participant
  Tool-->>UI: WebRTC join URL
```

## Features

- Full n8n automation environment (with SearXNG)
- Caddy reverse proxy + TLS
- Grafana + Prometheus monitoring
- **Agent dashboard** at the voice host root
  - Bridge ringing with answer / decline
  - Call actions (Hold / Transfer) on the WebRTC side
  - Per-user channels, recent rooms, recent calls
  - Dial pad (PSTN goes through the bridge)
  - Voicemail list
- Multiple call paths per user (`max_paths`)
- Optional cell ring on inbound
- WebRTC click-to-call links and personal queue
- Minimal CRM
- Configurable ports via `.env`
- Host-folder backups
- API-key auth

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

## Docs

- [DESIGN.md](DESIGN.md) — architecture and flows
- [docs/BRIDGE.md](docs/BRIDGE.md) — bridge, paths, ring, voicemail
- [docs/DASHBOARD.md](docs/DASHBOARD.md) — agent UI
- [docs/SIP-TRUNK.md](docs/SIP-TRUNK.md) — SIP trunk setup
- [docs/BACKUP.md](docs/BACKUP.md) — backup & restore
- [docs/MONITORING.md](docs/MONITORING.md) — health and logs
- [ARCHITECTURE.md](ARCHITECTURE.md)

## Status

Self-contained prototype. User is always WebRTC; SIP is a bridged backend leg.
