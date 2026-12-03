# Design Overview

Single-host Docker stack that gives AI agents (primarily n8n) **and users** WebRTC click-to-call links and SIP phone calls, plus a minimal CRM they can query.

Links can be short-lived (orchestrated by an agent) or named/persistent (including a direct personal queue link that can bypass n8n).

## How the pieces talk

```
n8n (or any agent)
   │  REST + webhooks
   ▼
webrtc-agent-tool          ← single front door
   │  LiveKit Server SDK / HTTP
   ▼
livekit-server  ↔  redis  ↔  livekit-sip
   │                │
   │                └─ SIP/RTP ←→ ITSP (Twilio, Telnyx, etc.)
   │
   └─ WebRTC ←→ Browser (via Coturn for NAT)
```

- **Agent tool** is the only service n8n talks to.
- **LiveKit** handles all media rooms (browser or SIP participants look the same).
- **livekit-sip** bridges phone calls into those rooms.
- **Coturn** provides TURN so browsers behind NAT can connect.
- **Redis** is required for LiveKit + SIP coordination.
- **Postgres** (existing or dedicated) stores the minimal CRM.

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
| Caddy (existing)   | 8443                 | TCP      | HTTPS for join links     |

Host networking is used for LiveKit, Coturn, and livekit-sip so media ports work reliably.

## Key flows

1. **Create click-to-call link** (short-lived or named)  
   n8n or user → `POST /links` (optional `room` name + metadata) → agent-tool creates/joins LiveKit room + token → returns URL  
   Caller opens URL → browser joins room → optional webhook to n8n

2. **Direct / persistent room link** (agent queue style)  
   `GET /me/link` or `POST /links` with a fixed room name → always returns a link to your waiting room  
   You stay joined; callers appear immediately. Optional lightweight join event.

3. **Outbound SIP call**  
   n8n → `POST /calls/outbound` → agent-tool asks SIP service to dial → participant joins room → same webhooks

4. **CRM lookup**  
   n8n → `GET /contacts?phone=…` or `/contacts/{id}/timeline` → agent-tool returns history so the workflow can decide what to do

5. **Email touch**  
   n8n receives email → `POST /contacts/{id}/interactions` with subject + snippet + link

6. **In-call controls**  
   `POST /rooms/{room}/participants/{id}/mute` or `/remove`

## Additional capabilities

- **Named / persistent rooms** — auto-created on first use; support both ephemeral and long-lived.
- **Waiting state** — optional short hold audio (static file) when caller joins before an agent.
- **Join metadata** — `caller_name`, `purpose`, `contact_id`, etc. stored on the call record and sent in webhooks.
- **Presence** — simple feed of who is in which room.

## Config automation

- User edits only `.env`
- `install.sh` renders `config/livekit.yaml`, `turnserver.conf`, and `sip.yaml` from templates
- Everything else is docker-compose + the agent-tool

See `ARCHITECTURE.md` for more detailed notes and `README.md` for install steps.
