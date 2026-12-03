# Agent Dashboard

The voice host root is the live agent softphone.

## Layout
- Dark sidebar: Active Rooms (BLF) + Recent rooms
- Main: chat for the selected room
- Right panel: inbound card, channels (dropdown + pin), recent calls, dial pad

## Working features
- Per-room chat history (text, URLs, files)
- Inbound card (labeled “From n8n” when identity starts with `agent-` or `workflow-`)
- BLF dots: gray idle, red busy, amber hold, blue pinned/n8n
- Channels stored in Postgres; pin from dropdown; transfer button
- Recent rooms (by last_seen) and recent calls lists
- Dial pad → outbound SIP (logged to calls table)
- Hold room always present
- API key in browser localStorage

## Not yet wired (known gaps)
- No true media move/transfer (transfer only sends a data message + webhook)
- No in-browser audio softphone
- Chat history is in-memory (lost on restart)
- Hold music upload exists but is not played automatically in the hold room
- Contact match on inbound is not shown in the UI yet

## Config
- `HOLD_ROOM` — default `hold`
- `N8N_CHANNELS` — comma-separated rooms seeded and pinned on startup
- `AGENT_TOOL_API_KEY` — used by the dashboard

## Static sample
See [`dashboard-sample.html`](dashboard-sample.html) for the target visual style.
