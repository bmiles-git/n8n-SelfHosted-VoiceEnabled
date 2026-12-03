# Agent Dashboard

The voice host root is the live agent softphone.

## Layout
- Dark sidebar with active rooms (BLF-style dots)
- Main chat area for the selected room
- Right panel: inbound card + dial pad + n8n channels

## Features that work
- **Per-room chat history** — click a room to load recent messages (text, URLs, files)
- **Inbound card** — appears when a participant joins; labeled “From n8n” if identity starts with `agent-` or `workflow-`
- **BLF status** — gray = idle, red = busy, amber = hold room, blue = n8n channel
- **n8n channels** — rooms listed in `N8N_CHANNELS` are always shown; transfer button sends the current room’s context to that channel
- Dial pad (outbound SIP)
- File attach and URL auto-linking in chat
- API key stored in the browser

## Hold room
A dedicated room (default `hold`, set with `HOLD_ROOM`) is always present and shown with an amber dot.

## n8n channels
Set `N8N_CHANNELS=support,sales` in `.env`. Those rooms appear in the sidebar and in the right-panel list. Use the Transfer button to notify the channel (webhook + data message).

## Static sample
See [`dashboard-sample.html`](dashboard-sample.html) for the target visual style.
