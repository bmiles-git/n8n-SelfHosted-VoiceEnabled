const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuid } = require('uuid');
const { WebhookReceiver, SipClient } = require('livekit-server-sdk');
const { pool, init } = require('./db');
const { createToken, ensureRoom, roomService } = require('./livekit');

const app = express();
app.use(express.json());
app.use(express.raw({ type: 'application/webhook+json' }));

const PORT = process.env.PORT || 3000;
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
const API_KEY = process.env.AGENT_TOOL_API_KEY;
const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY;
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET;
const LIVEKIT_HOST = process.env.LIVEKIT_URL || 'ws://127.0.0.1:7880';
const CADDY_PORT = process.env.CADDY_PORT || '8443';
const N8N_URL = process.env.N8N_HOST ? `https://${process.env.N8N_HOST}:${CADDY_PORT}` : '';
const GRAFANA_URL = process.env.GRAFANA_HOST ? `https://${process.env.GRAFANA_HOST}:${CADDY_PORT}` : '';
const SEARCH_URL = process.env.SEARCH_HOST ? `https://${process.env.SEARCH_HOST}:${CADDY_PORT}` : '';

const webhooks = new Map();
const sipClient = new SipClient(LIVEKIT_HOST, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
const webhookReceiver = new WebhookReceiver(LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

function auth(req, res, next) {
  if (!API_KEY) return next();
  const key = req.headers['x-api-key'] || req.query.api_key;
  if (key !== API_KEY) return res.status(401).json({ error: 'unauthorized' });
  next();
}

async function postWebhook(room, event, data = {}) {
  const url = webhooks.get(room);
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, room, ...data, ts: new Date().toISOString() }),
    });
  } catch (e) {
    console.log(JSON.stringify({ level: 'warn', event: 'webhook_failed', room, error: e.message }));
  }
}

// Diagnostic endpoints
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'webrtc-agent-tool', time: new Date().toISOString() }));

app.get('/backup-status', (req, res) => {
  const statusPath = path.join(process.cwd(), 'backups', 'status.json');
  try {
    const data = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
    res.json(data);
  } catch {
    res.json({ error: 'no backup status found', path: statusPath });
  }
});

app.get('/status', async (req, res) => {
  let db = 'unknown';
  try {
    await pool.query('SELECT 1');
    db = 'ok';
  } catch (e) {
    db = e.message;
  }
  res.json({
    service: 'webrtc-agent-tool',
    time: new Date().toISOString(),
    database: db,
    livekit_configured: !!(LIVEKIT_API_KEY && LIVEKIT_API_SECRET),
    public_base_url: PUBLIC_BASE_URL,
    n8n_url: N8N_URL,
    grafana_url: GRAFANA_URL,
  });
});

// ---------- Simple Agent Dashboard UI ----------
app.get('/', (req, res) => {
  const otherLinks = [
    N8N_URL && `<a href="${N8N_URL}" target="_blank">n8n</a>`,
    GRAFANA_URL && `<a href="${GRAFANA_URL}" target="_blank">Grafana</a>`,
    SEARCH_URL && `<a href="${SEARCH_URL}" target="_blank">SearXNG</a>`,
  ].filter(Boolean).join(' | ');

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Voice Agent Tool</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; background: #f5f7fa; }
    header { background: #1e293b; color: white; padding: 1rem 2rem; }
    nav a { color: #93c5fd; margin-right: 1.5rem; text-decoration: none; }
    main { padding: 2rem; max-width: 1100px; margin: 0 auto; }
    .card { background: white; border-radius: 8px; padding: 1.5rem; margin-bottom: 1.5rem; box-shadow: 0 1px 3px rgba(0,0,0,.1); }
    button, input { padding: .5rem 1rem; margin: .25rem; }
    #output { background: #1e293b; color: #e2e8f0; padding: 1rem; border-radius: 6px; white-space: pre-wrap; font-size: .85rem; max-height: 300px; overflow: auto; }
    .key-row { display: flex; gap: .5rem; align-items: center; }
    .other-links a { color: #93c5fd; margin-right: 1rem; }
    .dialpad { display: grid; grid-template-columns: repeat(3, 1fr); gap: .5rem; max-width: 240px; margin: 1rem 0; }
    .dialpad button { font-size: 1.2rem; padding: .8rem; }
    .call-buttons { display: flex; gap: .5rem; flex-wrap: wrap; }
  </style>
</head>
<body>
  <header>
    <h2 style="margin:0">Voice Agent Tool</h2>
    <nav>
      <a href="#dial">Dial</a>
      <a href="#links">Create Link</a>
      <a href="#me">My Direct Link</a>
      <a href="#presence">Presence</a>
      <a href="#contacts">Contacts</a>
      <a href="/join">Join Page</a>
    </nav>
    ${otherLinks ? `<div class="other-links" style="margin-top:.5rem;font-size:.9rem">Other interfaces: ${otherLinks}</div>` : ''}
  </header>
  <main>
    <div class="card">
      <h3>API Key</h3>
      <div class="key-row">
        <input id="apiKeyInput" type="password" placeholder="Paste AGENT_TOOL_API_KEY" style="flex:1">
        <button onclick="saveKey()">Save</button>
        <button onclick="clearKey()">Clear</button>
      </div>
      <p style="font-size:.85rem;color:#64748b;margin:.5rem 0 0">Stored only in this browser. Used for all requests below.<br>
      In n8n: create a <b>Header Auth</b> credential with Name = <code>x-api-key</code> and Value = your key.</p>
    </div>

    <div class="card" id="dial">
      <h3>Dial Pad (Outbound SIP)</h3>
      <input id="dialNumber" placeholder="+15551234567" style="width:100%;max-width:280px;font-size:1.1rem;">
      <div class="dialpad">
        <button onclick="dial('1')">1</button><button onclick="dial('2')">2</button><button onclick="dial('3')">3</button>
        <button onclick="dial('4')">4</button><button onclick="dial('5')">5</button><button onclick="dial('6')">6</button>
        <button onclick="dial('7')">7</button><button onclick="dial('8')">8</button><button onclick="dial('9')">9</button>
        <button onclick="dial('*')">*</button><button onclick="dial('0')">0</button><button onclick="dial('#')">#</button>
      </div>
      <div class="call-buttons">
        <button onclick="placeCall()" style="background:#16a34a;color:white;">Call</button>
        <button onclick="clearDial()">Clear</button>
        <button onclick="hangup()" style="background:#dc2626;color:white;">Hang up</button>
      </div>
      <p style="font-size:.85rem;color:#64748b;">Uses your configured SIP trunk. Room is created automatically.</p>
    </div>

    <div class="card" id="links">
      <h3>Create Click-to-Call Link</h3>
      <input id="room" placeholder="Room name (optional)">
      <input id="webhook" placeholder="Webhook URL (optional)">
      <button onclick="createLink()">Generate Link</button>
    </div>

    <div class="card" id="me">
      <h3>My Direct / Queue Link</h3>
      <button onclick="getMyLink()">Get Personal Link</button>
    </div>

    <div class="card" id="presence">
      <h3>Presence</h3>
      <button onclick="getPresence()">Refresh Presence</button>
    </div>

    <div class="card" id="contacts">
      <h3>Contacts</h3>
      <input id="searchPhone" placeholder="Search by phone">
      <button onclick="searchContacts()">Search</button>
      <div id="contactList"></div>
    </div>

    <div class="card">
      <h3>Output</h3>
      <div id="output">Ready.</div>
    </div>
  </main>
<script>
let apiKey = localStorage.getItem('voiceApiKey') || new URLSearchParams(location.search).get('api_key') || '';
document.getElementById('apiKeyInput').value = apiKey;

function getHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (apiKey) h['x-api-key'] = apiKey;
  return h;
}

function saveKey() {
  apiKey = document.getElementById('apiKeyInput').value.trim();
  if (apiKey) localStorage.setItem('voiceApiKey', apiKey);
  else localStorage.removeItem('voiceApiKey');
  log('API key ' + (apiKey ? 'saved' : 'cleared'));
}

function clearKey() {
  apiKey = '';
  document.getElementById('apiKeyInput').value = '';
  localStorage.removeItem('voiceApiKey');
  log('API key cleared');
}

function log(obj) {
  document.getElementById('output').textContent = typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2);
}

function dial(d) {
  const el = document.getElementById('dialNumber');
  el.value += d;
}

function clearDial() {
  document.getElementById('dialNumber').value = '';
}

async function placeCall() {
  const phone = document.getElementById('dialNumber').value.trim();
  if (!phone) return log('Enter a number');
  const r = await fetch('/calls/outbound', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ phone })
  });
  log(await r.json());
}

async function hangup() {
  log('Hang-up is handled by leaving the room or using the remove participant endpoint.');
}

async function createLink() {
  const body = {
    room: document.getElementById('room').value || undefined,
    webhook: document.getElementById('webhook').value || undefined
  };
  const r = await fetch('/links', { method: 'POST', headers: getHeaders(), body: JSON.stringify(body) });
  log(await r.json());
}

async function getMyLink() {
  const r = await fetch('/me/link', { headers: getHeaders() });
  log(await r.json());
}

async function getPresence() {
  const r = await fetch('/presence', { headers: getHeaders() });
  log(await r.json());
}

async function searchContacts() {
  const phone = document.getElementById('searchPhone').value;
  const r = await fetch('/contacts?phone=' + encodeURIComponent(phone), { headers: getHeaders() });
  const data = await r.json();
  log(data);
  document.getElementById('contactList').innerHTML = (Array.isArray(data) ? data : []).map(c =>
    '<div><b>' + (c.name || 'Unknown') + '</b> — ' + (c.phones || []).join(', ') + '</div>'
  ).join('') || 'No contacts';
}
</script>
</body></html>`);
});

// LiveKit webhook receiver
app.post('/livekit/webhook', async (req, res) => {
  try {
    const event = await webhookReceiver.receive(req.body, req.get('Authorization'));
    const room = event.room?.name;
    if (room) {
      await postWebhook(room, event.event, {
        participant: event.participant?.identity,
        raw: event.event,
      });
      if (event.event === 'participant_joined' || event.event === 'participant_left') {
        await pool.query(
          `UPDATE calls SET status = $1 WHERE room = $2 AND ended_at IS NULL`,
          [event.event, room]
        );
      }
    }
    res.sendStatus(200);
  } catch (e) {
    console.log(JSON.stringify({ level: 'error', event: 'livekit_webhook_error', error: e.message }));
    res.sendStatus(400);
  }
});

// Create link
app.post('/links', auth, async (req, res) => {
  const { room: requestedRoom, identity, metadata = {}, webhook } = req.body;
  const room = requestedRoom || `call-${uuid().slice(0, 8)}`;
  const id = identity || `user-${uuid().slice(0, 8)}`;

  await ensureRoom(room);
  if (webhook) webhooks.set(room, webhook);

  const token = await createToken(room, id, metadata);
  const url = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}`;

  await pool.query(
    `INSERT INTO calls (room, direction, type, status, metadata) VALUES ($1, 'inbound', 'webrtc', 'created', $2)`,
    [room, metadata]
  );

  await postWebhook(room, 'link_created', { url, metadata });
  res.json({ room, url, token });
});

// Direct link
app.get('/me/link', auth, async (req, res) => {
  const room = process.env.PERSONAL_ROOM || 'my-queue';
  await ensureRoom(room);
  const token = await createToken(room, 'agent-' + Date.now(), { role: 'agent' });
  const url = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}`;
  res.json({ room, url });
});

// Outbound SIP
app.post('/calls/outbound', auth, async (req, res) => {
  const { phone, room, metadata = {}, webhook, trunkId } = req.body;
  const targetRoom = room || `sip-${uuid().slice(0, 8)}`;
  const sipTrunkId = trunkId || process.env.SIP_TRUNK_ID;

  if (!sipTrunkId) return res.status(400).json({ error: 'SIP_TRUNK_ID required' });

  await ensureRoom(targetRoom);
  if (webhook) webhooks.set(targetRoom, webhook);

  try {
    await sipClient.createSipParticipant(sipTrunkId, phone, targetRoom, {
      participantIdentity: `sip-${phone.replace(/\D/g, '')}`,
      participantName: metadata.name || phone,
      waitUntilAnswered: false,
    });

    await pool.query(
      `INSERT INTO calls (room, direction, type, status, metadata) VALUES ($1, 'outbound', 'sip', 'dialing', $2)`,
      [targetRoom, { phone, ...metadata }]
    );

    await postWebhook(targetRoom, 'outbound_started', { phone });
    res.json({ room: targetRoom, status: 'dialing', phone });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Presence
app.get('/presence', auth, async (req, res) => {
  try {
    const rooms = await roomService.listRooms();
    const summary = await Promise.all(rooms.map(async r => {
      const participants = await roomService.listParticipants(r.name);
      return { room: r.name, participants: participants.length, identities: participants.map(p => p.identity) };
    }));
    res.json(summary);
  } catch (e) {
    res.json([]);
  }
});

// CRM
app.get('/contacts', auth, async (req, res) => {
  const { phone, email } = req.query;
  let q = 'SELECT * FROM contacts WHERE 1=1';
  const params = [];
  if (phone) { params.push(phone); q += ` AND $${params.length} = ANY(phones)`; }
  if (email) { params.push(email); q += ` AND $${params.length} = ANY(emails)`; }
  const { rows } = await pool.query(q, params);
  res.json(rows);
});

app.get('/contacts/:id/timeline', auth, async (req, res) => {
  const { id } = req.params;
  const calls = await pool.query('SELECT * FROM calls WHERE contact_id = $1 ORDER BY started_at DESC LIMIT 20', [id]);
  const interactions = await pool.query('SELECT * FROM interactions WHERE contact_id = $1 ORDER BY timestamp DESC LIMIT 20', [id]);
  res.json({ calls: calls.rows, interactions: interactions.rows });
});

app.post('/contacts/:id/interactions', auth, async (req, res) => {
  const { id } = req.params;
  const { type, subject, snippet, external_link, direction } = req.body;
  const { rows } = await pool.query(
    `INSERT INTO interactions (contact_id, type, subject, snippet, external_link, direction) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [id, type || 'email', subject, snippet, external_link, direction]
  );
  res.json(rows[0]);
});

app.post('/calls/:id/notes', auth, async (req, res) => {
  const { rows } = await pool.query(
    `INSERT INTO call_notes (call_id, content) VALUES ($1, $2) RETURNING *`,
    [req.params.id, req.body.content]
  );
  res.json(rows[0]);
});

app.post('/rooms/:room/participants/:identity/remove', auth, async (req, res) => {
  await roomService.removeParticipant(req.params.room, req.params.identity);
  await postWebhook(req.params.room, 'participant_removed', { identity: req.params.identity });
  res.json({ ok: true });
});

app.post('/events', auth, async (req, res) => {
  const { room, event, data } = req.body;
  await postWebhook(room, event, data);
  res.json({ ok: true });
});

// Join page
app.get('/join', (req, res) => {
  const lkUrl = LIVEKIT_HOST.replace(/^http/, 'ws');
  res.send(`<!DOCTYPE html>
<html><head><title>Join Call</title></head><body>
<h3>Joining...</h3>
<script type="module">
import { Room, RoomEvent } from 'https://cdn.jsdelivr.net/npm/livekit-client/+esm';
const params = new URLSearchParams(location.search);
const room = new Room();
room.on(RoomEvent.Connected, () => {
  document.body.innerHTML = '<p>Connected to <b>' + params.get('room') + '</b></p>';
});
try {
  await room.connect('${lkUrl}', params.get('token'));
} catch (e) {
  document.body.innerHTML = '<p>Error: ' + e.message + '</p>';
}
</script>
</body></html>`);
});

app.get('/hold.mp3', (req, res) => {
  res.status(204).end();
});

init().then(() => {
  app.listen(PORT, () => {
    console.log(JSON.stringify({ level: 'info', event: 'started', port: PORT }));
  });
}).catch(err => {
  console.error(JSON.stringify({ level: 'error', event: 'startup_failed', error: err.message }));
  process.exit(1);
});
