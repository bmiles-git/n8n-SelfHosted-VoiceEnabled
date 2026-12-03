# Agent Dashboard (Landing Page)

The voice host root is the main landing page and lightweight agent workspace.

## Layout

- **Top bar**: “Voice” + links to n8n / Grafana / SearXNG
- **Left column**: API key, dial pad, Call / Hang-up, quick actions
- **Right column**:
  - **Selected contact panel** (appears when you click a search result)
    - Name, phones
    - Timeline (recent calls + interactions)
    - Note field + Save (stores as an interaction)
  - Presence
  - Contact search (click a result to load the panel)
  - Debug output

## How CRM is used on the page

1. Search by phone.
2. Click a contact → detail panel loads with history.
3. Type a note and click **Save note** → it is stored and the timeline refreshes.

This keeps the page usable for a human agent without needing a separate CRM UI.
