# Design Overview

Single-host Docker stack. Users and agents always use **WebRTC**. SIP is a backend leg only, attached through a **bridge room** when the other party is a phone.

## Architecture

```mermaid
flowchart TB
  subgraph Edge
    Caddy
  end
  subgraph Core
    n8n
    Postgres[(Postgres)]
    Grafana
    SearXNG
  end
  subgraph VoicePlane
    Agent[webrtc-agent-tool]
    LK[livekit-server]
    Coturn
    Redis
    SIP[livekit-sip]
  end
  Browser((Browser)) -->|WebRTC| Coturn
  ITSP((ITSP / Phone)) -->|SIP/RTP| SIP
  n8n <-->|REST + webhooks| Agent
  Agent --> LK
  LK --- Coturn
  LK --- Redis
  LK --- SIP
  Caddy --> n8n
  Caddy --> Agent
  Caddy --> Grafana
  Caddy --> SearXNG
  Agent --> Postgres
```

## Key flows

### 1. Bridge inbound
Call hits the bridge first. The bridge rings the user’s UI and optionally their cell. Answer joins the same room over WebRTC. No answer → voicemail.

### 2. PSTN outbound
User dials a number. Backend creates a bridge room, adds a SIP participant, and returns a WebRTC join URL. The user never sees SIP.

### 3. User to user
Pure WebRTC into the other user’s queue or a shared channel.

### 4. Multiple paths
Each user has `max_paths` concurrent bridges (default 3). When full, new calls are rejected as “all paths busy” rather than a single busy signal.

## Call control
Hold and Transfer are WebRTC actions from the user’s point of view. The bridge adds or removes SIP legs as needed.

## Ports (defaults — override in `.env`)

| Service            | Port(s)              | Protocol | Purpose                  |
|--------------------|----------------------|----------|--------------------------|
| agent-tool         | 3000                 | TCP      | REST API + dashboard     |
| LiveKit            | 7880                 | TCP      | Signaling / API          |
| LiveKit            | 7881                 | TCP      | ICE/TCP fallback         |
| LiveKit            | 50000-50100          | UDP      | WebRTC media             |
| Coturn             | 3478                 | TCP/UDP  | STUN/TURN                |
| Coturn             | 5349                 | TCP/UDP  | TURN over TLS            |
| Coturn             | 49152-49200          | UDP      | TURN relay range         |
| Redis              | 6379                 | TCP      | Internal state           |
| livekit-sip        | 5060                 | UDP/TCP  | SIP signaling            |
| livekit-sip        | 10000-20000          | UDP      | SIP RTP media            |
| Caddy              | 8443                 | TCP      | HTTPS                    |

See [docs/BRIDGE.md](docs/BRIDGE.md) for endpoints and settings.
