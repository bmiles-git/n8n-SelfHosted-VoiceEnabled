# n8n-SelfHosted-VoiceEnabled

Lightweight self-hosted voice tool for AI agents. Browser-based WebRTC click-to-call links today; SIP via 3rd-party ITSPs later.

Designed as an **agent tool** (not a traditional PBX). Integrates with n8n (or similar) via REST + webhooks. Targets home users and small-to-medium businesses on a single Docker host.

## Goals

- Agent creates a short-lived click-to-call link (or embeddable URL).
- User opens the link in any modern browser → WebRTC audio (optional video) connects.
- Agent side can be a headless peer, browser tab, or n8n workflow that receives events and can act (collect data, route, transfer, conference).
- Simple presence and directory published as JSON/RSS-style feeds.
- Basic multi-party / transfer via invite APIs (start with 1–2, grow to a few concurrent paths).
- Extremely low resource use. Fits alongside an existing n8n + Caddy stack.
- Optional SIP later via LiveKit SIP service + Redis.

## Architecture (single host)

```
Internet / UniFi :8443
        ↓
     [Caddy]  ← existing TLS (Cloudflare DNS-01)
        ├── n8n
        ├── webrtc.home...  → webrtc-agent-tool (thin layer)
        ↓
     [webrtc-agent-tool]  ← REST + webhooks + presence feed
        ↓
     [livekit-server]     ← rooms, media, WebRTC
        ↓
     [coturn]             ← TURN for NAT
```

Later SIP addition:
- `redis`
- `livekit-sip` (SIP ↔ WebRTC bridge, host networking for RTP)

## Stack

- **livekit-server** — core SFU + rooms + APIs
- **coturn** — mandatory STUN/TURN
- **webrtc-agent-tool** — thin Node/Go service that creates links, posts events to agent webhooks, publishes presence, handles invite/forward
- Existing: n8n, Caddy, Postgres, Grafana/Prometheus (for future CDR + real-time dashboards)

## Status

Scaffolding started. Core WebRTC link generation + webhook events next.

## License

TBD — likely MIT or Apache-2.0 to match the lightweight open-source pieces we use.
