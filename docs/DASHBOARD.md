# Agent Dashboard

The voice host root is the live agent softphone. The user always works in WebRTC. SIP is hidden behind the bridge.

## Layout
- Dark sidebar: My Rooms + Recent
- Main: chat for the selected room
- Right panel: ringing, call actions, channels, recent calls, dial pad
- Top bar link to **Contacts** (`/crm`)

## CRM (`/crm`)
- Search contacts by name or phone
- Add a contact (name, phone, email, notes)
- Click a contact to edit and save
- Uses the same API key as the dashboard

## Bridge
- Inbound creates a bridge and shows a ringing card
- Answer returns a join URL
- Outbound dial of a number creates a bridge + SIP leg

## Settings (per user)
- Ring UI
- Also ring cell + number
- Max call paths (default 3)
- Voicemail on/off

See [BRIDGE.md](BRIDGE.md) for the API.
