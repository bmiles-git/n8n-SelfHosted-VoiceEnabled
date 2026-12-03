# Agent Dashboard

The built-in web UI lives at the root of the voice host (`https://$VOICE_HOST:8443/` or `http://localhost:3000/`).

## What you see

- **Header** with quick links
- **API Key** card — paste your key once (stored in browser localStorage)
- **Create Click-to-Call Link** — optional room name + webhook
- **My Direct / Queue Link** — one-click personal room
- **Presence** — refresh current rooms and participants
- **Contacts** — search by phone and see matches
- **Output** panel — shows the JSON response from each action

## Sample layout

```
┌────────────────────────────────────────────────────────┐
│ Voice Agent Tool                                 │
│ Create Link | My Direct Link | Presence | ...   │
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
