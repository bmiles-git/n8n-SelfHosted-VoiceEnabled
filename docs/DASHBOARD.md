# Agent Dashboard

Landing page with dial pad, lines (BLF), hold music upload, contact panel, and chat.

## Chat

- Select a room from the presence list
- Type a message and send
- The agent-tool injects the message into the LiveKit room via data channel
- Participants already in the room (browser or agent) can receive it
- Also forwarded as a webhook event so n8n can react

Useful for quick notes to someone already on a call or in a queue room.
