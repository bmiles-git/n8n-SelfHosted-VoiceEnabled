# Agent Dashboard

The voice host root is the live agent softphone.

## Layout
- Dark sidebar with active rooms (BLF-style dots)
- Main chat area for the selected room
- Right panel: inbound card + dial pad

## Features that work
- **Per-room chat history** — click a room to load recent messages (text, URLs, files)
- **Inbound card** — appears briefly when a participant joins a room
- **BLF status** — gray = idle, red = busy, amber = hold room
- Dial pad (outbound SIP)
- File attach and URL auto-linking in chat
- API key stored in the browser

## Hold room
A dedicated room (default name `hold`, set with `HOLD_ROOM`) is always present.
Upload hold music via the API or future UI; the room can play `/hold.mp3`.
The BLF shows it with an amber dot so you can see who is on hold.

## Static sample
See [`dashboard-sample.html`](dashboard-sample.html) for the target visual style.
