# n8n Authentication Setup

The voice agent-tool uses a simple API key (`AGENT_TOOL_API_KEY` in `.env`).

n8n’s credential manager stores it so your workflows don’t hard-code the key.

## Create the credential

1. In n8n go to **Credentials → New**.
2. Search for **Header Auth**.
3. Set:
   - **Name**: `x-api-key`
   - **Value**: the value of `AGENT_TOOL_API_KEY` from your `.env`
4. Save the credential (e.g. name it “Voice Agent Tool”).

## Use it in a workflow

On any HTTP Request node that calls the agent-tool:

- Authentication → Generic Credential Type → Header Auth
- Select the credential you just created

The node will automatically send `x-api-key: <your-key>`.

## Dashboard

The built-in dashboard (`/` on the voice host) has an API Key field.
Paste the same key once; it is stored only in your browser’s localStorage.

## Rotation

Change `AGENT_TOOL_API_KEY` in `.env`, restart the agent-tool, then update the n8n credential.
