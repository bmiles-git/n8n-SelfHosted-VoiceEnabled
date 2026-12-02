# Examples

- `n8n-create-link.json` — minimal HTTP node that creates a click-to-call link
- `n8n-full-flow.json` — sketch of webhook receiver + contact lookup + link creation

Import into n8n and adjust the URLs / API key.

Typical pattern:
1. Workflow A creates a link (or you use `/me/link`) and gives the URL to a caller.
2. Workflow B listens on the webhook path you registered.
3. On `participant_joined` (or `link_created`) it looks up the contact and decides next steps.
