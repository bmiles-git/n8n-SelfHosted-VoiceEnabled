const express = require('express');
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'webrtc-agent-tool' });
});

// TODO: link creation, CRM, webhooks, SIP outbound
app.post('/links', (req, res) => {
  res.json({ message: 'link creation coming soon', received: req.body });
});

app.listen(PORT, () => {
  console.log(JSON.stringify({ level: 'info', event: 'started', port: PORT }));
});
