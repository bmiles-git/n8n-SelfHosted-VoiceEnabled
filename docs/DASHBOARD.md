# Agent Dashboard

The built-in web UI lives at the root of the voice host (`https://$VOICE_HOST:8443/` or `http://localhost:3000/`).

## What you see

- **Header** with quick links
- **Other interfaces** (when configured): direct links to n8n, Grafana, and SearXNG
- **API Key** card — paste your key once (stored in browser localStorage)
- **Create Click-to-Call Link** — optional room name + webhook
- **My Direct / Queue Link** — one-click personal room
- **Presence** — refresh current rooms and participants
- **Contacts** — search by phone and see matches
- **Output** panel — shows the JSON response from each action

The n8n / Grafana / SearXNG links are built from the `N8N_HOST`, `GRAFANA_HOST`, and `SEARCH_HOST` values in your `.env` (plus the Caddy port).

## Sample layout

```
┌────────────────────────────────────────────────────────┐
│ Voice Agent Tool                                 │
│ Create Link | My Direct Link | Presence | ...   │
│ Other interfaces: n8n | Grafana | SearXNG       │
├────────────────────────────────────────────────────────┤
│ API Key: [****************] [Save] [Clear]      │
│ (stored in this browser only)                   │
├────────────────────────────────────────────────────────┤
│ Create Click-to-Call Link                       │
│ Room: [support]  Webhook: [https://...] [Go]    │
├────────────────────────────────────────────────────────┤
│ My Direct / Queue Link        [Get Personal Link]│
├────────────────────────────────────────────────────────┤
│ Presence                     [Refresh Presence] │
├────────────────────────────────────────────────────────┤
│ Contacts  Phone: [555...] [Search]              │
├────────────────────────────────────────────────────────┤
│ Output                                          │
│ { "room": "support", "url": "https://..." }       │
└────────────────────────────────────────────────────────┘
```

The page is intentionally minimal so it stays fast and works on mobile. All actions call the same REST endpoints that n8n uses.

See the main README for how to reach it after install.
