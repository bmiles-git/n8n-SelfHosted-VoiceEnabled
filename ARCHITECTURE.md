# Architecture Notes

## Core idea

This is a **tool for AI agents**, not traditional voice infrastructure.

- Agents (primarily n8n workflows) create short-lived click-to-call links.
- Users join via browser.
- Events (call created, joined, hangup, invite, transfer) are posted to agent-defined webhooks.
- Presence and directory are simple JSON feeds.
- Conference / transfer are agent-driven actions via API.

## v1 scope (WebRTC only)

1. POST /links → returns short-lived URL
2. Browser joins via the URL
3. Webhook events to the creating agent
4. Simple presence feed
5. Basic invite / forward endpoint

## Later

- SIP via livekit-sip + Redis
- Grafana dashboards (CDR, real-time active calls, quality)
- Resource containers (prompts, recordings) as simple volumes/feeds

## Open questions

- Language for the thin agent tool: Node.js (easiest with LiveKit SDK) or Go?
- How short-lived should links be? Token-based?
- Security model for v1 (domain allowlist, optional token, open)?
- Exact event schema for webhooks and CDR.
