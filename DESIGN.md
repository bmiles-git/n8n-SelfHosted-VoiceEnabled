# Design Overview

Single-host Docker stack that gives AI agents (primarily n8n) **and users** WebRTC click-to-call links and SIP phone calls, plus a minimal CRM they can query.

Links can be short-lived (orchestrated by an agent) or named/persistent (including a direct personal queue link that can bypass n8n).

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

### 1. Orchestrated click-to-call
```mermaid
sequenceDiagram
  participant A as Agent / n8n
  participant T as agent-tool
  participant L as LiveKit
  participant C as Caller browser
  A->>T: POST /links {webhook, metadata}
  T->>L: ensure room + token
  T-->>A: URL
  C->>L: join
  L->>T: participant_joined webhook
  T->>A: forward event
  A->>T: GET /contacts or POST note
```

### 2. Direct / personal queue
```mermaid
flowchart LR
  AgentUser[Agent already in room] --> Room[Persistent LiveKit room]
  Caller[Caller clicks /me/link] --> Room
  Room --> Audio[Immediate two-way audio]
```

### 3. Outbound SIP
```mermaid
sequenceDiagram
  participant A as n8n
  participant T as agent-tool
  participant S as livekit-sip
  participant P as Phone
  A->>T: POST /calls/outbound {phone}
  T->>S: CreateSIPParticipant
  S->>P: SIP INVITE
  P-->>S: answered
  S->>T: participant joined
  T->>A: webhook
```

## Ports (defaults — override in `.env`)

| Service            | Port(s)              | Protocol | Purpose                  |
|--------------------|----------------------|----------|--------------------------|
| agent-tool         | 3000                 | TCP      | REST API + join page     |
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

## Additional capabilities

- Named / persistent rooms
- Waiting state + optional hold audio
- Join metadata
- Presence feed
- In-call mute / remove

See `ARCHITECTURE.md` and the README for install steps.
