const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuid } = require('uuid');
const { WebhookReceiver, SipClient, RoomServiceClient } = require('livekit-server-sdk');
const { pool, init } = require('./db');
const { createToken, ensureRoom, roomService } = require('./livekit');

const app = express();
app.use(express.json());
app.use(express.raw({ type: 'application/webhook+json' }));

const upload = multer({ dest: path.join(__dirname, '..', 'hold') });
const HOLD_FILE = path.join(__dirname, '..', 'hold', 'hold.mp3');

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
const roomClient = new RoomServiceClient(LIVEKIT_HOST.replace(/^ws/, 'http'), LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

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
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, room, ...data, ts: new Date().toISOString() }) });
  } catch (e) {}
}

app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
app.get('/hold.mp3', (req, res) => fs.existsSync(HOLD_FILE) ? res.sendFile(HOLD_FILE) : res.status(404).send('No hold music'));
app.post('/hold/upload', auth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  fs.mkdirSync(path.dirname(HOLD_FILE), { recursive: true });
  fs.renameSync(req.file.path, HOLD_FILE);
  res.json({ ok: true });
});

app.post('/chat', auth, async (req, res) => {
  const { room, message, from } = req.body;
  if (!room || !message) return res.status(400).json({ error: 'room and message required' });
  try {
    await roomClient.sendData(room, Buffer.from(JSON.stringify({ type: 'chat', from: from || 'dashboard', message, ts: new Date().toISOString() })), 'reliable');
    await postWebhook(room, 'chat', { from, message });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/', (req, res) => {
  const links = [N8N_URL && `<a href="${N8N_URL}" target="_blank">n8n</a>`, GRAFANA_URL && `<a href="${GRAFANA_URL}" target="_blank">Grafana</a>`, SEARCH_URL && `<a href="${SEARCH_URL}" target="_blank">Search</a>`].filter(Boolean).join('');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Voice</title>
<style>
  :root { --sidebar:#1e2937; --accent:#0ea5e9; --bg:#f1f5f9; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:var(--bg); height:100vh; display:flex; flex-direction:column; }
  header { background:#0f172a; color:white; padding:.6rem 1.2rem; display:flex; align-items:center; justify-content:space-between; }
  header h1 { margin:0; font-size:1.1rem; }
  .header-links a { color:#7dd3fc; margin-left:1rem; text-decoration:none; font-size:.85rem; }
  .layout { flex:1; display:flex; overflow:hidden; }
  .sidebar { width:280px; background:var(--sidebar); color:#e2e8f0; display:flex; flex-direction:column; }
  .sidebar h3 { margin:1rem 1rem .5rem; font-size:.75rem; text-transform:uppercase; color:#94a3b8; }
  .room-list { flex:1; overflow:auto; }
  .room-item { padding:.75rem 1rem; cursor:pointer; border-left:3px solid transparent; }
  .room-item:hover, .room-item.active { background:#334155; border-left-color:var(--accent); }
  .main { flex:1; display:flex; flex-direction:column; }
  .context-header { background:white; border-bottom:1px solid #e2e8f0; padding:1rem 1.5rem; display:flex; justify-content:space-between; align-items:center; }
  .chat-area { flex:1; overflow:auto; padding:1.5rem; }
  .msg { margin-bottom:.75rem; max-width:70%; }
  .msg.me { margin-left:auto; text-align:right; }
  .msg .bubble { display:inline-block; padding:.6rem .9rem; border-radius:12px; background:#e2e8f0; }
  .msg.me .bubble { background:var(--accent); color:white; }
  .composer { background:white; border-top:1px solid #e2e8f0; padding:1rem 1.5rem; display:flex; gap:.5rem; }
  .composer input { flex:1; padding:.7rem 1rem; border:1px solid #e2e8f0; border-radius:8px; }
  .composer button { background:var(--accent); color:white; border:none; border-radius:8px; padding:.7rem 1.2rem; cursor:pointer; }
  .dialer { position:fixed; bottom:1.5rem; right:1.5rem; background:white; border-radius:16px; box-shadow:0 10px 40px rgba(0,0,0,.15); padding:1rem; width:280px; }
  .dialpad { display:grid; grid-template-columns:repeat(3,1fr); gap:.4rem; margin:.5rem 0; }
  .dialpad button { padding:.8rem; font-size:1.1rem; border:none; background:#f1f5f9; border-radius:8px; cursor:pointer; }
  .key-input { margin:.5rem 1rem; }
  .key-input input { width:100%; padding:.4rem; border-radius:6px; border:1px solid #475569; background:#334155; color:white; }
  #status { font-size:.8rem; color:#64748b; padding:0 1.5rem .5rem; }
</style>
</head>
<body>
<header>
  <h1>Voice</h1>
  <div class="header-links">${links}</div>
</header>
<div class="layout">
  <div class="sidebar">
    <div class="key-input"><input id="apiKeyInput" type="password" placeholder="API key" onchange="saveKey()"></div>
    <h3>Active Rooms</h3>
    <div class="room-list" id="roomList"></div>
  </div>
  <div class="main">
    <div class="context-header">
      <h2 id="currentRoom">Select a room</h2>
      <button onclick="refreshRooms()" style="background:#e2e8f0;border:none;padding:.4rem .8rem;border-radius:6px;cursor:pointer">Refresh</button>
    </div>
    <div id="status"></div>
    <div class="chat-area" id="chatArea"></div>
    <div class="composer">
      <input id="chatMsg" placeholder="Type a message…" onkeydown="if(event.key==='Enter')sendChat()">
      <button onclick="sendChat()">Send</button>
    </div>
  </div>
</div>
<div class="dialer">
  <input id="dialNumber" placeholder="Number" style="width:100%;padding:.6rem;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:.5rem">
  <div class="dialpad">
    <button onclick="dial('1')">1</button><button onclick="dial('2')">2</button><button onclick="dial('3')">3</button>
    <button onclick="dial('4')">4</button><button onclick="dial('5')">5</button><button onclick="dial('6')">6</button>
    <button onclick="dial('7')">7</button><button onclick="dial('8')">8</button><button onclick="dial('9')">9</button>
    <button onclick="dial('*')">*</button><button onclick="dial('0')">0</button><button onclick="dial('#')">#</button>
  </div>
  <button onclick="placeCall()" style="width:100%;background:#16a34a;color:white;border:none;padding:.7rem;border-radius:8px;cursor:pointer">Call</button>
</div>
<script>
let apiKey = localStorage.getItem('voiceApiKey') || '';
let currentRoom = '';
document.getElementById('apiKeyInput').value = apiKey;
function saveKey() { apiKey = document.getElementById('apiKeyInput').value.trim(); localStorage.setItem('voiceApiKey', apiKey); status('Key saved'); }
function getHeaders() { return apiKey ? { 'x-api-key': apiKey, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }; }
function status(msg) { document.getElementById('status').textContent = msg; }
function dial(d) { document.getElementById('dialNumber').value += d; }
async function placeCall() {
  const phone = document.getElementById('dialNumber').value.trim();
  if (!phone) return status('Enter a number');
  status('Dialing...');
  try {
    const r = await fetch('/calls/outbound', { method: 'POST', headers: getHeaders(), body: JSON.stringify({ phone }) });
    const data = await r.json();
    status(data.error || ('Dialing ' + phone + ' in ' + data.room));
    if (!data.error) document.getElementById('dialNumber').value = '';
  } catch (e) { status('Call failed'); }
}
async function refreshRooms() {
  try {
    const r = await fetch('/presence', { headers: getHeaders() });
    const rooms = await r.json();
    document.getElementById('roomList').innerHTML = (rooms || []).map(rm =>
      '<div class="room-item' + (rm.room === currentRoom ? ' active' : '') + '" onclick="selectRoom(\'' + rm.room + '\')">' +
      '<div class="name">' + rm.room + '</div><div class="meta">' + rm.participants + ' in room</div></div>'
    ).join('') || '<div style="padding:1rem;color:#94a3b8">No active rooms</div>';
  } catch { status('Could not load rooms'); }
}
function selectRoom(room) {
  currentRoom = room;
  document.getElementById('currentRoom').textContent = room;
  document.getElementById('chatArea').innerHTML = '<div style="color:#64748b;text-align:center;margin-top:2rem">Chat for ' + room + '</div>';
  status('Selected ' + room);
  refreshRooms();
}
async function sendChat() {
  if (!currentRoom) return status('Select a room first');
  const message = document.getElementById('chatMsg').value.trim();
  if (!message) return;
  try {
    const r = await fetch('/chat', { method: 'POST', headers: getHeaders(), body: JSON.stringify({ room: currentRoom, message, from: 'You' }) });
    const data = await r.json();
    if (data.ok) {
      document.getElementById('chatArea').innerHTML += '<div class="msg me"><div class="bubble">' + message + '</div></div>';
      document.getElementById('chatMsg').value = '';
      document.getElementById('chatArea').scrollTop = document.getElementById('chatArea').scrollHeight;
      status('Sent');
    } else status(data.error || 'Send failed');
  } catch { status('Send failed'); }
}
refreshRooms();
setInterval(refreshRooms, 10000);
</script>
</body></html>`);
});

app.post('/livekit/webhook', async (req, res) => {
  try {
    const event = await webhookReceiver.receive(req.body, req.get('Authorization'));
    const room = event.room?.name;
    if (room) await postWebhook(room, event.event, { participant: event.participant?.identity });
    res.sendStatus(200);
  } catch { res.sendStatus(400); }
});

app.post('/links', auth, async (req, res) => {
  const room = req.body.room || `call-${uuid().slice(0, 8)}`;
  await ensureRoom(room);
  if (req.body.webhook) webhooks.set(room, req.body.webhook);
  const token = await createToken(room, req.body.identity || 'user', req.body.metadata || {});
  res.json({ room, url: `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}` });
});

app.get('/me/link', auth, async (req, res) => {
  const room = process.env.PERSONAL_ROOM || 'my-queue';
  await ensureRoom(room);
  const token = await createToken(room, 'agent-' + Date.now(), { role: 'agent' });
  res.json({ room, url: `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}` });
});

app.post('/calls/outbound', auth, async (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ error: 'phone required' });
  const room = `sip-${uuid().slice(0, 8)}`;
  const trunk = process.env.SIP_TRUNK_ID;
  if (!trunk) return res.status(400).json({ error: 'SIP_TRUNK_ID not set' });
  await ensureRoom(room);
  try {
    await sipClient.createSipParticipant(trunk, phone, room, { participantIdentity: 'sip-' + phone.replace(/\D/g, '') });
    res.json({ room, status: 'dialing', phone });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/presence', auth, async (req, res) => {
  try {
    const rooms = await roomService.listRooms();
    const summary = await Promise.all(rooms.map(async r => ({
      room: r.name,
      participants: (await roomService.listParticipants(r.name)).length
    })));
    res.json(summary);
  } catch { res.json([]); }
});

app.get('/contacts', auth, async (req, res) => {
  const { phone } = req.query;
  let q = 'SELECT * FROM contacts';
  const params = [];
  if (phone) { q += ' WHERE $1 = ANY(phones)'; params.push(phone); }
  const { rows } = await pool.query(q, params);
  res.json(rows);
});

app.get('/contacts/:id/timeline', auth, async (req, res) => {
  const interactions = await pool.query('SELECT * FROM interactions WHERE contact_id = $1 ORDER BY timestamp DESC LIMIT 10', [req.params.id]);
  res.json({ interactions: interactions.rows });
});

app.post('/contacts/:id/interactions', auth, async (req, res) => {
  const { type, snippet } = req.body;
  const { rows } = await pool.query('INSERT INTO interactions (contact_id, type, snippet) VALUES ($1,$2,$3) RETURNING *', [req.params.id, type || 'note', snippet]);
  res.json(rows[0]);
});

app.get('/join', (req, res) => {
  const lkUrl = LIVEKIT_HOST.replace(/^http/, 'ws');
  res.send(`<!DOCTYPE html><html><head><title>Join</title></head><body style="font-family:system-ui;padding:2rem">
<h3>Joining call...</h3>
<div id="status"></div>
<script type="module">
import { Room, RoomEvent } from 'https://cdn.jsdelivr.net/npm/livekit-client/+esm';
const params = new URLSearchParams(location.search);
const status = document.getElementById('status');
const room = new Room();
room.on(RoomEvent.Connected, () => { status.textContent = 'Connected to ' + params.get('room'); });
room.on(RoomEvent.Disconnected, () => { status.textContent = 'Disconnected'; });
try {
  await room.connect('${lkUrl}', params.get('token'));
} catch (e) {
  status.textContent = 'Error: ' + e.message;
}
</script></body></html>`);
});

init().then(() => {
  app.listen(PORT, () => console.log(JSON.stringify({ level: 'info', event: 'started', port: PORT })));
}).catch(err => {
  console.error(JSON.stringify({ level: 'error', event: 'startup_failed', error: err.message }));
  process.exit(1);
});
