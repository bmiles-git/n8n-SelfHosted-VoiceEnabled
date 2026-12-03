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

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'webrtc-agent-tool', time: new Date().toISOString() }));

app.get('/backup-status', (req, res) => {
  const statusPath = path.join(process.cwd(), 'backups', 'status.json');
  try {
    const data = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
    res.json(data);
  } catch {
    res.json({ error: 'no backup status found' });
  }
});

app.get('/status', async (req, res) => {
  let db = 'unknown';
  try { await pool.query('SELECT 1'); db = 'ok'; } catch (e) { db = e.message; }
  res.json({ service: 'webrtc-agent-tool', time: new Date().toISOString(), database: db, public_base_url: PUBLIC_BASE_URL });
});

// ---------- Landing Page / Hub ----------
app.get('/', (req, res) => {
  const otherLinks = [
    N8N_URL && `<a href="${N8N_URL}" target="_blank">n8n</a>`,
    GRAFANA_URL && `<a href="${GRAFANA_URL}" target="_blank">Grafana</a>`,
    SEARCH_URL && `<a href="${SEARCH_URL}" target="_blank">SearXNG</a>`,
  ].filter(Boolean).join(' · ');

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Voice</title>
<style>
  :root { --bg: #f8fafc; --card: #fff; --text: #0f172a; --muted: #64748b; --accent: #16a34a; --danger: #dc2626; --border: #e2e8f0; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; background: var(--bg); color: var(--text); }
  header { background: #0f172a; color: white; padding: .9rem 1.5rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: .5rem; }
  header h1 { margin: 0; font-size: 1.25rem; font-weight: 600; }
  .links a { color: #93c5fd; margin-left: 1rem; text-decoration: none; font-size: .9rem; }
  .container { max-width: 1200px; margin: 0 auto; padding: 1.5rem; display: grid; grid-template-columns: 380px 1fr; gap: 1.5rem; }
  @media (max-width: 900px) { .container { grid-template-columns: 1fr; } }
  .card { background: var(--card); border-radius: 12px; padding: 1.25rem; box-shadow: 0 1px 3px rgba(0,0,0,.06); border: 1px solid var(--border); }
  .card h3 { margin: 0 0 1rem; font-size: 1rem; }
  input, button, textarea { font: inherit; }
  input, textarea { width: 100%; padding: .6rem .8rem; border: 1px solid var(--border); border-radius: 8px; margin-bottom: .5rem; }
  button { padding: .55rem 1rem; border: none; border-radius: 8px; cursor: pointer; background: #e2e8f0; }
  button.primary { background: var(--accent); color: white; }
  button.danger { background: var(--danger); color: white; }
  .dialpad { display: grid; grid-template-columns: repeat(3, 1fr); gap: .4rem; margin: .75rem 0; }
  .dialpad button { font-size: 1.15rem; padding: .75rem; }
  .btn-row { display: flex; gap: .5rem; flex-wrap: wrap; }
  .contact-item { padding: .5rem; border-bottom: 1px solid var(--border); cursor: pointer; }
  .contact-item:hover { background: #f1f5f9; }
  #timeline { font-size: .85rem; max-height: 220px; overflow: auto; }
  #output { background: #0f172a; color: #e2e8f0; padding: .75rem; border-radius: 8px; font-size: .8rem; max-height: 140px; overflow: auto; white-space: pre-wrap; }
  .key-row { display: flex; gap: .5rem; }
  .key-row input { flex: 1; margin: 0; }
</style>
</head>
<body>
<header>
  <h1>Voice</h1>
  <div class="links">${otherLinks || ''}</div>
</header>

<div class="container">
  <div>
    <div class="card">
      <h3>API Key</h3>
      <div class="key-row">
        <input id="apiKeyInput" type="password" placeholder="Paste key">
        <button onclick="saveKey()">Save</button>
      </div>
    </div>

    <div class="card" style="margin-top:1rem">
      <h3>Dial</h3>
      <input id="dialNumber" placeholder="+1 555 123 4567">
      <div class="dialpad">
        <button onclick="dial('1')">1</button><button onclick="dial('2')">2</button><button onclick="dial('3')">3</button>
        <button onclick="dial('4')">4</button><button onclick="dial('5')">5</button><button onclick="dial('6')">6</button>
        <button onclick="dial('7')">7</button><button onclick="dial('8')">8</button><button onclick="dial('9')">9</button>
        <button onclick="dial('*')">*</button><button onclick="dial('0')">0</button><button onclick="dial('#')">#</button>
      </div>
      <div class="btn-row">
        <button class="primary" onclick="placeCall()">Call</button>
        <button onclick="clearDial()">Clear</button>
        <button class="danger" onclick="hangup()">Hang up</button>
      </div>
    </div>

    <div class="card" style="margin-top:1rem">
      <h3>Quick actions</h3>
      <button onclick="getMyLink()">My queue link</button>
      <button onclick="createLink()">New click-to-call</button>
    </div>
  </div>

  <div>
    <div class="card" id="selectedCard" style="display:none">
      <h3 id="selectedName">Contact</h3>
      <div id="selectedMeta" style="color:var(--muted);font-size:.9rem;margin-bottom:.75rem"></div>
      <div id="timeline"></div>
      <textarea id="noteInput" rows="3" placeholder="Add a note..."></textarea>
      <button class="primary" onclick="saveNote()">Save note</button>
    </div>

    <div class="card" style="margin-top:1rem">
      <h3>Presence <button style="float:right;font-size:.8rem" onclick="getPresence()">Refresh</button></h3>
      <div id="presenceList">—</div>
    </div>

    <div class="card" style="margin-top:1rem">
      <h3>Contacts</h3>
      <input id="searchPhone" placeholder="Search phone" onkeydown="if(event.key==='Enter')searchContacts()">
      <button onclick="searchContacts()">Search</button>
      <div id="contactList" style="margin-top:.75rem"></div>
    </div>

    <div class="card" style="margin-top:1rem">
      <h3>Debug</h3>
      <div id="output">Ready.</div>
    </div>
  </div>
</div>

<script>
let apiKey = localStorage.getItem('voiceApiKey') || '';
let selectedContactId = null;
let selectedCallId = null;
document.getElementById('apiKeyInput').value = apiKey;

function getHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (apiKey) h['x-api-key'] = apiKey;
  return h;
}
function saveKey() {
  apiKey = document.getElementById('apiKeyInput').value.trim();
  apiKey ? localStorage.setItem('voiceApiKey', apiKey) : localStorage.removeItem('voiceApiKey');
  log(apiKey ? 'Key saved' : 'Key cleared');
}
function log(o) { document.getElementById('output').textContent = typeof o === 'string' ? o : JSON.stringify(o, null, 2); }
function dial(d) { document.getElementById('dialNumber').value += d; }
function clearDial() { document.getElementById('dialNumber').value = ''; }

async function placeCall() {
  const phone = document.getElementById('dialNumber').value.trim();
  if (!phone) return log('Enter a number');
  const r = await fetch('/calls/outbound', { method: 'POST', headers: getHeaders(), body: JSON.stringify({ phone }) });
  log(await r.json());
}
function hangup() { log('Leave the room or use remove participant to hang up.'); }

async function getMyLink() {
  const r = await fetch('/me/link', { headers: getHeaders() });
  const data = await r.json();
  log(data);
  if (data.url) prompt('Your queue link:', data.url);
}
async function createLink() {
  const r = await fetch('/links', { method: 'POST', headers: getHeaders(), body: '{}' });
  const data = await r.json();
  log(data);
  if (data.url) prompt('Click-to-call link:', data.url);
}
async function getPresence() {
  const r = await fetch('/presence', { headers: getHeaders() });
  const data = await r.json();
  log(data);
  document.getElementById('presenceList').innerHTML = (data || []).map(p =>
    '<div><b>' + p.room + '</b> — ' + p.participants + ' participant(s)</div>'
  ).join('') || 'No active rooms';
}

async function searchContacts() {
  const phone = document.getElementById('searchPhone').value;
  const r = await fetch('/contacts?phone=' + encodeURIComponent(phone), { headers: getHeaders() });
  const data = await r.json();
  log(data);
  document.getElementById('contactList').innerHTML = (Array.isArray(data) ? data : []).map(c =>
    '<div class="contact-item" onclick="selectContact(\'' + c.id + '\')"><b>' + (c.name || 'Unknown') + '</b><br><small>' + (c.phones || []).join(', ') + '</small></div>'
  ).join('') || 'No matches';
}

async function selectContact(id) {
  selectedContactId = id;
  selectedCallId = null;
  const r = await fetch('/contacts/' + id + '/timeline', { headers: getHeaders() });
  const data = await r.json();
  const contact = (await (await fetch('/contacts?phone=', { headers: getHeaders() })).json()).find(c => c.id === id) || {};
  document.getElementById('selectedName').textContent = contact.name || 'Contact';
  document.getElementById('selectedMeta').textContent = (contact.phones || []).join(', ');
  const items = [
    ...(data.calls || []).map(c => '<div>• Call ' + (c.started_at || '') + ' — ' + (c.status || '') + '</div>'),
    ...(data.interactions || []).map(i => '<div>• ' + (i.type || 'note') + ': ' + (i.snippet || i.subject || '') + '</div>')
  ];
  document.getElementById('timeline').innerHTML = items.join('') || '<div style="color:var(--muted)">No history yet</div>';
  document.getElementById('selectedCard').style.display = 'block';
  document.getElementById('noteInput').value = '';
  log({ selected: id, timeline: data });
}

async function saveNote() {
  const content = document.getElementById('noteInput').value.trim();
  if (!content || !selectedContactId) return log('Select a contact and enter a note');
  const r = await fetch('/contacts/' + selectedContactId + '/interactions', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ type: 'note', snippet: content, subject: 'Note from dashboard' })
  });
  const data = await r.json();
  log(data);
  document.getElementById('noteInput').value = '';
  selectContact(selectedContactId);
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
      await postWebhook(room, event.event, { participant: event.participant?.identity });
      if (event.event === 'participant_joined' || event.event === 'participant_left') {
        await pool.query(`UPDATE calls SET status = $1 WHERE room = $2 AND ended_at IS NULL`, [event.event, room]);
      }
    }
    res.sendStatus(200);
  } catch (e) {
    console.log(JSON.stringify({ level: 'error', event: 'livekit_webhook_error', error: e.message }));
    res.sendStatus(400);
  }
});

app.post('/links', auth, async (req, res) => {
  const { room: requestedRoom, identity, metadata = {}, webhook } = req.body;
  const room = requestedRoom || `call-${uuid().slice(0, 8)}`;
  const id = identity || `user-${uuid().slice(0, 8)}`;
  await ensureRoom(room);
  if (webhook) webhooks.set(room, webhook);
  const token = await createToken(room, id, metadata);
  const url = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}`;
  await pool.query(`INSERT INTO calls (room, direction, type, status, metadata) VALUES ($1, 'inbound', 'webrtc', 'created', $2)`, [room, metadata]);
  await postWebhook(room, 'link_created', { url, metadata });
  res.json({ room, url, token });
});

app.get('/me/link', auth, async (req, res) => {
  const room = process.env.PERSONAL_ROOM || 'my-queue';
  await ensureRoom(room);
  const token = await createToken(room, 'agent-' + Date.now(), { role: 'agent' });
  const url = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}`;
  res.json({ room, url });
});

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
    await pool.query(`INSERT INTO calls (room, direction, type, status, metadata) VALUES ($1, 'outbound', 'sip', 'dialing', $2)`, [targetRoom, { phone, ...metadata }]);
    await postWebhook(targetRoom, 'outbound_started', { phone });
    res.json({ room: targetRoom, status: 'dialing', phone });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/presence', auth, async (req, res) => {
  try {
    const rooms = await roomService.listRooms();
    const summary = await Promise.all(rooms.map(async r => {
      const participants = await roomService.listParticipants(r.name);
      return { room: r.name, participants: participants.length, identities: participants.map(p => p.identity) };
    }));
    res.json(summary);
  } catch (e) { res.json([]); }
});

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
  const { rows } = await pool.query(`INSERT INTO call_notes (call_id, content) VALUES ($1, $2) RETURNING *`, [req.params.id, req.body.content]);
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

app.get('/join', (req, res) => {
  const lkUrl = LIVEKIT_HOST.replace(/^http/, 'ws');
  res.send(`<!DOCTYPE html><html><head><title>Join</title></head><body><h3>Joining...</h3>
<script type="module">
import { Room, RoomEvent } from 'https://cdn.jsdelivr.net/npm/livekit-client/+esm';
const params = new URLSearchParams(location.search);
const room = new Room();
room.on(RoomEvent.Connected, () => { document.body.innerHTML = '<p>Connected to <b>' + params.get('room') + '</b></p>'; });
try { await room.connect('${lkUrl}', params.get('token')); } catch (e) { document.body.innerHTML = '<p>Error: ' + e.message + '</p>'; }
</script></body></html>`);
});

app.get('/hold.mp3', (req, res) => res.status(204).end());

init().then(() => {
  app.listen(PORT, () => console.log(JSON.stringify({ level: 'info', event: 'started', port: PORT })));
}).catch(err => {
  console.error(JSON.stringify({ level: 'error', event: 'startup_failed', error: err.message }));
  process.exit(1);
});
