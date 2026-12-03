# Architecture Notes

## Core idea

This is a **tool for AI agents**, not traditional voice infrastructure.

- Agents (primarily n8n workflows) **or users** can create click-to-call links.
- Links can be:
  - **Short-lived / ephemeral** (auto-generated room, ideal for orchestrated agent flows)
  - **Named / persistent** (fixed room such as `support` or `my-queue`)
  - **Direct personal link** (`GET /me/link`) that bypasses n8n when you just want someone to reach you
- Users join via any modern browser.
- Events (created, joined, left, hangup, etc.) can be posted to agent-defined webhooks.
- Presence and directory are simple JSON feeds.
- Conference / transfer / mute / remove are available via API.
- Minimal CRM lets agents look up history and make decisions.

## Current scope

- WebRTC click-to-call (ephemeral + named + direct)
- Inbound & outbound SIP
- Minimal CRM (contacts, calls, notes, email interaction summaries)
- LiveKit webhook forwarding
- Configurable ports, install-time config generation, backups
- Grafana dashboards

## Later / optional

- Richer hold audio / IVR-style prompts
- Recording via LiveKit egress
- More advanced dispatch rules for inbound SIP
