# Creating a SIP Trunk

The agent-tool uses LiveKit’s SIP service. You need one outbound (and optionally inbound) trunk.

## 1. Create the trunk via LiveKit CLI or API

Using the LiveKit CLI (easiest):

```bash
# Install CLI if needed: https://docs.livekit.io/home/cli/cli-setup/
lk sip outbound create \
  --name "my-itsp" \
  --address "sip.provider.com" \
  --numbers "+15551234567" \
  --auth-user "your-sip-username" \
  --auth-pass "your-sip-password"
```

Or with the server SDK / HTTP API. The command returns a trunk ID that looks like `ST_xxxxxxxxxxxx`.

## 2. Put the trunk ID in `.env`

```
SIP_TRUNK_ID=ST_xxxxxxxxxxxx
```

## 3. (Optional) Inbound trunk

```bash
lk sip inbound create \
  --name "inbound" \
  --numbers "+15551234567" \
  --allowed-addresses "sip.provider.com"
```

Then create a dispatch rule so inbound calls land in a room (or call the agent-tool).

## 4. Point LiveKit webhooks at the agent-tool

In `config/livekit.yaml` (or via CLI):

```yaml
webhook:
  urls:
    - http://webrtc-agent-tool:3000/livekit/webhook
  api_key: ${LIVEKIT_API_KEY}
```

Restart the stack after changes.

## Test outbound

```bash
curl -X POST http://localhost:3000/calls/outbound \
  -H "x-api-key: $AGENT_TOOL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone":"+15557654321","webhook":"https://your-n8n/webhook/voice"}'
```

See LiveKit SIP docs for full trunk and dispatch-rule options.
