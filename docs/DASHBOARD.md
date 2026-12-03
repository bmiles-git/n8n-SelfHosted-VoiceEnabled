# Agent Dashboard

The voice host root is the live agent softphone. The user always works in WebRTC. SIP is hidden behind the bridge.

## Layout
- Dark sidebar: My Rooms + Recent
- Main: chat for the selected room
- Right panel:
  - Ringing card (answer / decline)
  - Call Actions (Hold / Transfer)
  - My Channels (pin)
  - Recent calls
  - Dial pad (PSTN uses the bridge)
  - Voicemail count / list

## Bridge
- Inbound creates a bridge and shows a ringing card
- Answer returns a join URL and opens it
- Decline drops the ring
- Outbound dial of a number creates a bridge + SIP leg and joins the user via WebRTC

## Settings (per user)
- Ring UI
- Also ring cell + number
- Max call paths (default 3)
- Voicemail on/off

## Still partial
- Hold music is not auto-played
- Chat history is in-memory
- True media move is not used (self-hosted); handoff is join-link based

See [BRIDGE.md](BRIDGE.md) for the API.
