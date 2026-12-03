# Agent Dashboard

The voice host root is the live agent softphone. The user always works in WebRTC. SIP is hidden behind the bridge.

## Layout
- Dark sidebar: My Rooms + Recent
- Main: chat for the selected room
- Right panel: ringing, call actions, channels, recent calls, dial pad
- Top bar link to **Contacts** (`/crm`)

## CRM (`/crm`)
- Search, add, and edit contacts
- Fields: name, company, phone, email, address, notes
- Last-actions timeline from interactions
- Same API key as the dashboard

## Inbound card
When a call rings, the card looks up the caller in contacts and shows name, company, phone, email, and address when matched.

## Bridge
- Inbound creates a bridge and shows a ringing card
- Answer returns a join URL
- Outbound dial of a number creates a bridge + SIP leg

See [BRIDGE.md](BRIDGE.md) for the API.
