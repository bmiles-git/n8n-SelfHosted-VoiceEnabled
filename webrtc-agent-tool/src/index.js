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
const roomClient = new RoomServiceClient(LIVEKIT_HOST, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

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

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.get('/hold.mp3', (req, res) => {
  if (fs.existsSync(HOLD_FILE)) return res.sendFile(HOLD_FILE);
  res.status(404).send('No hold music');
});

app.post('/hold/upload', auth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  fs.mkdirSync(path.dirname(HOLD_FILE), { recursive: true });
  fs.renameSync(req.file.path, HOLD_FILE);
  res.json({ ok: true });
});

// Simple chat: send a data message into a room
app.post('/chat', auth, async (req, res) => {
  const { room, message, from } = req.body;
  if (!room || !message) return res.status(400).json({ error: 'room and message required' });
  try {
    await roomClient.sendData(room, Buffer.from(JSON.stringify({
      type: 'chat',
      from: from || 'dashboard',
      message,
      ts: new Date().toISOString()
    })), 'reliable');
    await postWebhook(room, 'chat', { from: from || 'dashboard', message });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- Landing Page ----------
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
  :root { --bg:#f8fafc; --card:#fff; --border:#e2e8f0; --accent:#16a34a; }
  * { box-sizing:border-box; }
  body { font-family:system-ui,sans-serif; margin:0; background:var(--bg); }
  header { background:#0f172a; color:white; padding:.9rem 1.5rem; display:flex; justify-content:space-between; align-items:center; }
  header h1 { margin:0; font-size:1.25rem; }
  .links a { color:#93c5fd; margin-left:1rem; text-decoration:none; }
  .container { max-width:1200px; margin:0 auto; padding:1.5rem; display:grid; grid-template-columns:380px 1fr; gap:1.5rem; }
  @media (max-width:900px) { .container { grid-template-columns:1fr; } }
  .card { background:var(--card); border-radius:12px; padding:1.25rem; border:1px solid var(--border); margin-bottom:1rem; }
  input, button, textarea, select { font:inherit; }
  input, textarea, select { width:100%; padding:.6rem; border:1px solid var(--border); border-radius:8px; margin-bottom:.5rem; }
  button { padding:.5rem 1rem; border:none; border-radius:8px; cursor:pointer; background:#e2e8f0; }
  button.primary { background:var(--accent); color:white; }
  .dialpad { display:grid; grid-template-columns:repeat(3,1fr); gap:.4rem; margin:.75rem 0; }
  .lines { display:flex; gap:.5rem; flex-wrap:wrap; }
  .line { width:70px; height:50px; border-radius:8px; display:flex; align-items:center; justify-content:center; font-size:.8rem; font-weight:600; background:#e2e8f0; }
  .line.busy { background:#fca5a5; }
  #chatLog { font-size:.85rem; max-height:140px; overflow:auto; background:#f1f5f9; padding:.5rem; border-radius:6px; margin-bottom:.5rem; }
</style>
</head>
<body>
<header>
  <h1>Voice</h1>
  <div class="links">${otherLinks}</div>
</header>
<div class="container">
  <div>
    <div class="card">
      <h3>API Key</h3>
      <input id="apiKeyInput" type="password" placeholder="Paste key">
      <button onclick="saveKey()">Save</button>
    </div>
    <div class="card">
      <h3>Dial</h3>
      <input id="dialNumber" placeholder="+15551234567">
      <div class="dialpad">
        <button onclick="dial('1')">1</button><button onclick="dial('2')">2</button><button onclick="dial('3')">3</button>
        <button onclick="dial('4')">4</button><button onclick="dial('5')">5</button><button onclick="dial('6')">6</button>
        <button onclick="dial('7')">7</button><button onclick="dial('8')">8</button><button onclick="dial('9')">9</button>
        <button onclick="dial('*')">*</button><button onclick="dial('0')">0</button><button onclick="dial('#')">#</button>
      </div>
      <button class="primary" onclick="placeCall()">Call</button>
      <button onclick="clearDial()">Clear</button>
    </div>
    <div class="card">
      <h3>Hold Music</h3>
      <input type="file" id="holdFile" accept="audio/*">
      <button onclick="uploadHold()">Upload</button>
    </div>
  </div>
  <div>
    <div class="card">
      <h3>Lines <button style="float:right;font-size:.8rem" onclick="refreshLines()">Refresh</button></h3>
      <div class="lines" id="lines"></div>
    </div>
    <div class="card">
      <h3>Chat</h3>
      <select id="chatRoom"><option value="">Select room from presence</option></select>
      <div id="chatLog"></div>
      <input id="chatMsg" placeholder="Message..." onkeydown="if(event.key==='Enter')sendChat()">
      <button class="primary" onclick="sendChat()">Send</button>
    </div>
    <div class="card" id="selectedCard" style="display:none">
      <h3 id="selectedName">Contact</h3>
      <div id="timeline"></div>
      <textarea id="noteInput" rows="2" placeholder="Note..."></textarea>
      <button class="primary" onclick="saveNote()">Save note</button>
    </div>
    <div class="card">
      <h3>Contacts</h3>
      <input id="searchPhone" placeholder="Search phone">
      <button onclick="searchContacts()">Search</button>
      <div id="contactList"></div>
    </div>
    <div class="card">
      <div id="output" style="font-size:.8rem;background:#0f172a;color:#e2e8f0;padding:.5rem;border-radius:6px;max-height:100px;overflow:auto">Ready</div>
    </div>
  </div>
</div>
<script>
let apiKey = localStorage.getItem('voiceApiKey') || '';
let selectedContactId = null;
document.getElementById('apiKeyInput').value = apiKey;
function getHeaders() { const h = {'Content-Type':'application/json'}; if (apiKey) h['x-api-key'] = apiKey; return h; }
function saveKey() { apiKey = document.getElementById('apiKeyInput').value.trim(); apiKey ? localStorage.setItem('voiceApiKey', apiKey) : localStorage.removeItem('voiceApiKey'); }
function log(o) { document.getElementById('output').textContent = typeof o === 'string' ? o : JSON.stringify(o, null, 2); }
function dial(d) { document.getElementById('dialNumber').value += d; }
function clearDial() { document.getElementById('dialNumber').value = ''; }
async function placeCall() {
  const phone = document.getElementById('dialNumber').value.trim();
  if (!phone) return;
  const r = await fetch('/calls/outbound', { method:'POST', headers:getHeaders(), body:JSON.stringify({phone}) });
  log(await r.json());
}
async function uploadHold() {
  const file = document.getElementById('holdFile').files[0];
  if (!file) return;
  const fd = new FormData(); fd.append('file', file);
  const r = await fetch('/hold/upload', { method:'POST', headers: apiKey ? {'x-api-key':apiKey} : {}, body:fd });
  log(await r.json());
}
async function refreshLines() {
  const r = await fetch('/presence', { headers:getHeaders() });
  const data = await r.json();
  document.getElementById('lines').innerHTML = (data||[]).slice(0,8).map((p,i) =>
    '<div class="line '+(p.participants>0?'busy':'')+'">L'+(i+1)+'</div>'
  ).join('') || '<div class="line">—</div>';
  const sel = document.getElementById('chatRoom');
  const current = sel.value;
  sel.innerHTML = '<option value="">Select room</option>' + (data||[]).map(p => '<option value="'+p.room+'">'+p.room+'</option>').join('');
  if (current) sel.value = current;
}
async function sendChat() {
  const room = document.getElementById('chatRoom').value;
  const message = document.getElementById('chatMsg').value.trim();
  if (!room || !message) return log('Select a room and type a message');
  const r = await fetch('/chat', { method:'POST', headers:getHeaders(), body:JSON.stringify({ room, message, from: 'dashboard' }) });
  const data = await r.json();
  log(data);
  if (data.ok) {
    document.getElementById('chatLog').innerHTML += '<div><b>You:</b> '+message+'</div>';
    document.getElementById('chatMsg').value = '';
  }
}
async function searchContacts() {
  const phone = document.getElementById('searchPhone').value;
  const r = await fetch('/contacts?phone=' + encodeURIComponent(phone), { headers:getHeaders() });
  const data = await r.json();
  document.getElementById('contactList').innerHTML = (data||[]).map(c =>
    '<div style="padding:.4rem;cursor:pointer" onclick="selectContact(\''+c.id+'\')"><b>'+(c.name||'Unknown')+'</b></div>'
  ).join('') || 'None';
}
async function selectContact(id) {
  selectedContactId = id;
  const r = await fetch('/contacts/' + id + '/timeline', { headers:getHeaders() });
  const data = await r.json();
  document.getElementById('selectedName').textContent = 'Contact';
  document.getElementById('timeline').innerHTML = (data.interactions||[]).map(i => '<div>• '+(i.snippet||'')+'</div>').join('') || 'No history';
  document.getElementById('selectedCard').style.display = 'block';
}
async function saveNote() {
  if (!selectedContactId) return;
  const snippet = document.getElementById('noteInput').value;
  await fetch('/contacts/' + selectedContactId + '/interactions', {
    method:'POST', headers:getHeaders(), body:JSON.stringify({type:'note', snippet})
  });
  document.getElementById('noteInput').value = '';
  selectContact(selectedContactId);
}
refreshLines();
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
  const room = req.body.room || `call-${uuid().slice(0,8)}`;
  await ensureRoom(room);
  const token = await createToken(room, 'user', {});
  res.json({ room, url: `${PUBLIC_BASE_URL}/join?room=${room}&token=${token}` });
});

app.get('/me/link', auth, async (req, res) => {
  const room = process.env.PERSONAL_ROOM || 'my-queue';
  await ensureRoom(room);
  const token = await createToken(room, 'agent', { role: 'agent' });
  res.json({ room, url: `${PUBLIC_BASE_URL}/join?room=${room}&token=${token}` });
});

app.post('/calls/outbound', auth, async (req, res) => {
  const { phone } = req.body;
  const room = `sip-${uuid().slice(0,8)}`;
  const trunk = process.env.SIP_TRUNK_ID;
  if (!trunk) return res.status(400).json({ error: 'no trunk' });
  await ensureRoom(room);
  try {
    await sipClient.createSipParticipant(trunk, phone, room, { participantIdentity: 'sip-' + phone });
    res.json({ room, status: 'dialing' });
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
  const { type, snippet, subject } = req.body;
  const { rows } = await pool.query(
    'INSERT INTO interactions (contact_id, type, snippet, subject) VALUES ($1,$2,$3,$4) RETURNING *',
    [req.params.id, type || 'note', snippet, subject]
  );
  res.json(rows[0]);
});

app.get('/join', (req, res) => res.send('<h3>Join</h3>'));

init().then(() => app.listen(PORT)).catch(console.error);
