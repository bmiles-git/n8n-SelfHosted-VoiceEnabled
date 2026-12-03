# Agent Dashboard

The landing page is designed to feel more like Microsoft Teams or a lightweight Salesforce console.

## Layout

- **Left sidebar**: API key + list of active rooms (presence)
- **Main area**:
  - Header showing the selected room
  - Large chat area
  - Composer at the bottom
- **Floating dialer** (bottom-right): number field + dial pad + Call button

## Behavior

- Click a room in the sidebar to make it the active context
- Chat messages are sent into that LiveKit room
- Dialer stays available without covering the chat
- Rooms refresh automatically every few seconds

This keeps calling, presence, and messaging in one workspace.
