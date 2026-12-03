# Bridge model

All external calls hit a **bridge room** first. The user always stays on WebRTC. SIP is only a backend leg.

## Call paths
Each user has `max_paths` (default 3) concurrent bridges. When all are in use, new calls get `all paths busy` instead of a single busy signal.

## Inbound
`POST /bridge/inbound` with `{ caller, targetUser? }`
- Creates a bridge room
- Rings the UI (if `ring_ui`)
- Optionally rings the cell (if `ring_cell` + `cell_number`)
- After 25s with no answer → voicemail (if enabled)

## Outbound to PSTN
`POST /bridge/outbound` with `{ phone }`
- Creates a bridge room
- Adds a SIP participant for the number
- Returns a WebRTC join URL for the user

## Answer / decline
- `POST /bridge/:id/answer` — marks answered, returns join URL
- `POST /bridge/:id/decline` — declines
- `GET /bridge/ringing` — list ringing bridges

## Settings
`GET/POST /settings`
- `ring_ui`, `ring_cell`, `cell_number`, `max_paths`, `voicemail_enabled`

## Voicemail
`GET /voicemails` — list for the current user
