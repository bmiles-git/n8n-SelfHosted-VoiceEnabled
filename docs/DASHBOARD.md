# Agent Dashboard

The voice host root is the live agent softphone.

## Layout
- Dark sidebar: My Rooms (BLF) + Recent rooms
- Main: chat for the selected room
- Right panel: inbound card, My Channels (dropdown + pin + Hand to), recent calls, dial pad

## Per-user channels
Each API key maps to a `user_id`. All rooms and pins are scoped to that user.
- Hold room: `{userId}-hold`
- Personal queue: `{userId}-queue`
- Other rooms created by that user are prefixed with the user id

## Handoff
Clicking **Hand to [channel]** calls `/transfer`, which:
- Ensures the target room exists
- Generates a join URL/token for the receiving agent
- Sends a data message + webhook with the join URL
- Opens the join link in a new tab

## Working features
- Per-room chat history (text, URLs, files)
- Inbound card (labeled “From n8n” when identity starts with `agent-` or `workflow-`)
- BLF dots: gray idle, red busy, amber hold, blue pinned
- Channels stored in Postgres (per user); pin from dropdown
- Recent rooms and recent calls
- Dial pad → outbound SIP
- API key in browser localStorage

## Not yet wired
- True media move (handoff is signaling + join link; receiving agent joins and takes over)
- In-browser audio softphone
- Chat history is in-memory
- Hold music not auto-played

## Config
- `AGENT_TOOL_API_KEY` — used by the dashboard (also identifies the user)
