const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { v4: uuid } = require('uuid');
const { WebhookReceiver, SipClient, RoomServiceClient } = require('livekit-server-sdk');
const { pool, init } = require('./db');
const { createToken, ensureRoom, roomService } = require('./livekit');
const { callTypeFromRoom, allowedActions } = require('./call-types');
const { mountActionRoutes } = require('./routes-actions');
const { mountBridgeRoutes } = require('./routes-bridge');
const { mountCrmExtra } = require('./routes-crm-extra');

const app = express();
app.use(express.json());
app.use(express.raw({ type: 'application/webhook+json' }));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

const upload = multer({ dest: path.join(__dirname, '..', 'uploads') });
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

const webhooks = new Map();
const chatHistory = new Map();
const inboundEvents = [];
const sipClient = new SipClient(LIVEKIT_HOST, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
const webhookReceiver = new WebhookReceiver(LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
const roomClient = new RoomServiceClient(LIVEKIT_HOST.replace(/^ws/, 'http'), LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

function userIdFromKey(key) {
  if (!key) return 'default';
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

function auth(req, res, next) {
  if (!API_KEY) return next();
  const key = req.headers['x-api-key'] || req.query.api_key;
  if (key !== API_KEY) return res.status(401).json({ error: 'unauthorized' });
  req.userId = userIdFromKey(key);
  next();
}

mountActionRoutes(app, { auth, ensureRoom, createToken, PUBLIC_BASE_URL, sipClient, roomService, roomClient });
mountBridgeRoutes(app, { auth, ensureRoom, createToken, PUBLIC_BASE_URL, sipClient });
mountCrmExtra(app, { auth });

function isAgentIdentity(id) {
  return id && (id.startsWith('agent-') || id.startsWith('workflow-'));
}

function holdRoomFor(userId) {
  return `${userId}-hold`;
}

function queueRoomFor(userId) {
  return `${userId}-queue`;
}

async function postWebhook(room, event, data = {}) {
  const url = webhooks.get(room);
  if (!url) return;
  try {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, room, ...data, ts: new Date().toISOString() }) });
  } catch (e) {}
}

function pushChat(room, entry) {
  if (!chatHistory.has(room)) chatHistory.set(room, []);
  const list = chatHistory.get(room);
  list.push(entry);
  if (list.length > 100) list.shift();
}

async function upsertChannel(name, userId, type = 'room', pinned = false) {
  await pool.query(
    `INSERT INTO channels (name, user_id, type, pinned, last_seen) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (name, user_id) DO UPDATE SET last_seen = now()`,
    [name, userId, type, pinned]
  );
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
  const { room, message, from, type, url, filename } = req.body;
  if (!room || (!message && !url)) return res.status(400).json({ error: 'room and message or url required' });
  const payload = { type: type || 'chat', from: from || 'dashboard', message: message || '', url: url || null, filename: filename || null, ts: new Date().toISOString() };
  pushChat(room, payload);
  try {
    await roomClient.sendData(room, Buffer.from(JSON.stringify(payload)), 'reliable');
    await postWebhook(room, 'chat', payload);
    res.json({ ok: true, payload });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/chat/:room', auth, (req, res) => res.json(chatHistory.get(req.params.room) || []));

app.post('/chat/upload', auth, upload.single('file'), async (req, res) => {
  const { room, from } = req.body;
  if (!req.file || !room) return res.status(400).json({ error: 'file and room required' });
  const url = `${PUBLIC_BASE_URL}/uploads/${req.file.filename}`;
  const payload = { type: 'file', from: from || 'dashboard', message: req.file.originalname, url, filename: req.file.originalname, ts: new Date().toISOString() };
  pushChat(room, payload);
  try {
    await roomClient.sendData(room, Buffer.from(JSON.stringify(payload)), 'reliable');
    await postWebhook(room, 'chat', payload);
    res.json({ ok: true, url, filename: req.file.originalname });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/inbound', auth, (req, res) => res.json(inboundEvents.filter(e => !e.userId || e.userId === req.userId).slice(-5)));

app.get('/channels', auth, async (req, res) => {
  const { rows } = await pool.query('SELECT name, type, pinned FROM channels WHERE user_id = $1 ORDER BY name', [req.userId]);
  res.json(rows);
});

app.get('/channels/recent', auth, async (req, res) => {
  const { rows } = await pool.query('SELECT name, last_seen FROM channels WHERE user_id = $1 ORDER BY last_seen DESC LIMIT 8', [req.userId]);
  res.json(rows);
});

app.post('/channels/:name/pin', auth, async (req, res) => {
  await pool.query('UPDATE channels SET pinned = true WHERE name = $1 AND user_id = $2', [req.params.name, req.userId]);
  res.json({ ok: true });
});

app.post('/channels/:name/unpin', auth, async (req, res) => {
  await pool.query('UPDATE channels SET pinned = false WHERE name = $1 AND user_id = $2', [req.params.name, req.userId]);
  res.json({ ok: true });
});

app.get('/calls/recent', auth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, room, direction, type, status, started_at FROM calls ORDER BY started_at DESC LIMIT 12'
  );
  res.json(rows);
});

app.get('/room/:name/type', auth, (req, res) => {
  const type = callTypeFromRoom(req.params.name);
  res.json({ room: req.params.name, type, actions: allowedActions(type) });
});

app.get('/', (req, res) => {
  const links = [`<a href="/crm">Contacts</a>`, N8N_URL && `<a href="${N8N_URL}" target="_blank">n8n</a>`, GRAFANA_URL && `<a href="${GRAFANA_URL}" target="_blank">Grafana</a>`].filter(Boolean).join(' · ');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Voice — Agent Softphone</title>
<style>
  :root { --sidebar:#0f172a; --accent:#0ea5e9; --bg:#f8fafc; --border:#e2e8f0; --green:#16a34a; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:system-ui,-apple-system,sans-serif; background:var(--bg); height:100vh; display:flex; }
  .sidebar { width:260px; background:var(--sidebar); color:#e2e8f0; display:flex; flex-direction:column; }
  .brand { padding:1.1rem 1.2rem; display:flex; align-items:center; gap:.6rem; border-bottom:1px solid #1e293b; }
  .brand-icon { width:28px; height:28px; background:var(--accent); border-radius:8px; display:flex; align-items:center; justify-content:center; }
  .section-title { padding:1rem 1.2rem .4rem; font-size:.7rem; text-transform:uppercase; color:#64748b; }
  .room-list, .recent-list { overflow:auto; }
  .room, .recent-item { padding:.55rem 1.2rem; display:flex; align-items:center; gap:.6rem; cursor:pointer; font-size:.85rem; }
  .room:hover, .room.active, .recent-item:hover { background:#1e293b; }
  .room .dot { width:8px; height:8px; border-radius:50%; }
  .dot.idle { background:#64748b; } .dot.busy { background:#ef4444; } .dot.hold { background:#f59e0b; } .dot.n8n { background:#3b82f6; } .dot.sip { background:#a855f7; }
  .room .info { flex:1; }
  .room .name { font-size:.85rem; }
  .room .meta { font-size:.7rem; color:#94a3b8; }
  .main { flex:1; display:flex; flex-direction:column; }
  .topbar { background:white; border-bottom:1px solid var(--border); padding:.7rem 1.5rem; display:flex; justify-content:space-between; align-items:center; }
  .content { flex:1; display:flex; overflow:hidden; }
  .chat-panel { flex:1; padding:1rem; display:flex; flex-direction:column; }
  .chat-card { background:white; border-radius:12px; border:1px solid var(--border); flex:1; display:flex; flex-direction:column; }
  .chat-header { padding:.8rem 1rem; border-bottom:1px solid var(--border); }
  .messages { flex:1; overflow:auto; padding:1rem; }
  .msg { margin-bottom:.8rem; }
  .msg .text { display:inline-block; background:#f1f5f9; padding:.5rem .8rem; border-radius:12px; }
  .msg.me { text-align:right; }
  .msg.me .text { background:#e0f2fe; }
  .composer { padding:.75rem 1rem; border-top:1px solid var(--border); display:flex; gap:.5rem; align-items:center; }
  .composer input[type=text] { flex:1; padding:.6rem; border:1px solid var(--border); border-radius:8px; }
  .composer button { background:var(--accent); color:white; border:none; border-radius:8px; padding:.6rem 1rem; cursor:pointer; }
  .right { width:320px; padding:1rem; display:flex; flex-direction:column; gap:1rem; overflow:auto; }
  .card { background:white; border-radius:12px; border:1px solid var(--border); padding:1rem; }
  .inbound { border-left:4px solid var(--accent); }
  .dialpad { display:grid; grid-template-columns:repeat(3,1fr); gap:.35rem; margin:.6rem 0; }
  .dialpad button { padding:.6rem; border:none; background:#f1f5f9; border-radius:8px; cursor:pointer; }
  .call-btn { width:100%; background:var(--green); color:white; border:none; padding:.65rem; border-radius:8px; cursor:pointer; }
  .action-btn { flex:1; padding:.5rem; border:1px solid var(--border); background:#f8fafc; border-radius:8px; cursor:pointer; }
  .channel-btn, .call-item { width:100%; text-align:left; margin-bottom:.3rem; padding:.4rem .6rem; border:1px solid var(--border); background:#f8fafc; border-radius:6px; cursor:pointer; font-size:.85rem; }
  .key-input { margin:.5rem 1.2rem; }
  .key-input input { width:100%; padding:.4rem; border-radius:6px; border:1px solid #475569; background:#334155; color:white; }
  #status { font-size:.75rem; color:#64748b; padding:.3rem 1rem; }
  #callTypeBadge { font-size:.75rem; color:#64748b; }
  select { width:100%; padding:.4rem; margin-bottom:.4rem; }
</style>
</head>
<body>
<div class="sidebar">
  <div class="brand"><div class="brand-icon">📞</div><strong>Agent Softphone</strong></div>
  <div class="key-input"><input id="apiKeyInput" type="password" placeholder="API key" onchange="saveKey()"></div>
  <div class="section-title">My Rooms</div>
  <div class="room-list" id="roomList"></div>
  <div class="section-title">Recent</div>
  <div class="recent-list" id="recentRooms"></div>
</div>
<div class="main">
  <div class="topbar">
    <div><strong id="currentRoom">Select a room</strong><div id="callTypeBadge"></div><div style="font-size:.75rem;color:#64748b">${links}</div></div>
    <button onclick="refreshRooms()" style="background:#e2e8f0;border:none;padding:.4rem .8rem;border-radius:6px;cursor:pointer">Refresh</button>
  </div>
  <div id="status"></div>
  <div class="content">
    <div class="chat-panel">
      <div class="chat-card">
        <div class="chat-header">Chat</div>
        <div class="messages" id="chatArea"></div>
        <div class="composer">
          <input type="file" id="fileInput" style="display:none" onchange="uploadFile()">
          <button onclick="document.getElementById('fileInput').click()" title="Attach">📎</button>
          <input id="chatMsg" type="text" placeholder="Message or paste a URL…" onkeydown="if(event.key==='Enter')sendChat()">
          <button onclick="sendChat()">Send</button>
        </div>
      </div>
    </div>
    <div class="right">
      <div class="card inbound" id="inboundCard" style="display:none">
        <h3 id="inboundTitle" style="margin-bottom:.4rem">Incoming</h3>
        <div id="inboundBody"></div>
      </div>
      <div class="card">
        <h3 style="margin-bottom:.5rem">Call Actions</h3>
        <div style="display:flex;gap:.4rem;margin-bottom:.5rem">
          <button class="action-btn" onclick="doHold()">Hold</button>
          <button class="action-btn" onclick="doTransfer()">Transfer</button>
        </div>
        <input id="transferTarget" placeholder="Channel name or SIP number" style="width:100%;padding:.45rem;border:1px solid var(--border);border-radius:6px;margin-bottom:.4rem">
        <div id="actionHint" style="font-size:.75rem;color:#64748b"></div>
      </div>
      <div class="card">
        <h3 style="margin-bottom:.5rem">My Channels</h3>
        <select id="channelSelect"></select>
        <button onclick="pinSelected()" style="width:100%;margin-bottom:.4rem">Pin</button>
        <div id="pinnedList"></div>
      </div>
      <div class="card">
        <h3 style="margin-bottom:.5rem">Recent Calls</h3>
        <div id="recentCalls"></div>
      </div>
      <div class="card">
        <h3 style="margin-bottom:.6rem">Dial Pad</h3>
        <input id="dialNumber" placeholder="Number" style="width:100%;padding:.55rem;border:1px solid var(--border);border-radius:8px;margin-bottom:.4rem">
        <div class="dialpad">
          <button onclick="dial('1')">1</button><button onclick="dial('2')">2</button><button onclick="dial('3')">3</button>
          <button onclick="dial('4')">4</button><button onclick="dial('5')">5</button><button onclick="dial('6')">6</button>
          <button onclick="dial('7')">7</button><button onclick="dial('8')">8</button><button onclick="dial('9')">9</button>
          <button onclick="dial('*')">*</button><button onclick="dial('0')">0</button><button onclick="dial('#')">#</button>
        </div>
        <button class="call-btn" onclick="placeCall()">Call</button>
      </div>
    </div>
  </div>
</div>
<script>
let apiKey = localStorage.getItem('voiceApiKey') || '';
let currentRoom = '';
let currentType = '';
let currentActions = {};
let allChannels = [];
document.getElementById('apiKeyInput').value = apiKey;
function saveKey() { apiKey = document.getElementById('apiKeyInput').value.trim(); localStorage.setItem('voiceApiKey', apiKey); status('Key saved'); loadChannels(); refreshRooms(); }
function getHeaders() { return apiKey ? { 'x-api-key': apiKey, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }; }
function status(msg) { document.getElementById('status').textContent = msg; }
function dial(d) { document.getElementById('dialNumber').value += d; }
function linkify(text) { return (text||'').replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank">$1</a>'); }
function renderMsg(m) {
  const cls = m.from === 'You' ? 'msg me' : 'msg';
  const content = m.url ? '<a href="'+m.url+'" target="_blank">'+(m.filename||m.url)+'</a>' : linkify(m.message);
  return '<div class="'+cls+'"><div class="text">'+content+'</div></div>';
}
async function placeCall() {
  const phone = document.getElementById('dialNumber').value.trim();
  if (!phone) return status('Enter a number');
  status('Dialing...');
  try {
    const r = await fetch('/calls/outbound', { method: 'POST', headers: getHeaders(), body: JSON.stringify({ phone }) });
    const data = await r.json();
    status(data.error || ('Dialing ' + phone));
    if (!data.error) document.getElementById('dialNumber').value = '';
    loadRecentCalls();
  } catch { status('Call failed'); }
}
async function doHold() {
  if (!currentRoom) return status('Select a room first');
  status('Holding...');
  try {
    const r = await fetch('/hold', { method: 'POST', headers: getHeaders(), body: JSON.stringify({ room: currentRoom }) });
    const data = await r.json();
    status(data.ok ? ('Hold via ' + data.mechanism) : (data.error || 'Hold failed'));
    if (data.joinUrl) window.open(data.joinUrl, '_blank');
  } catch { status('Hold failed'); }
}
async function doTransfer() {
  if (!currentRoom) return status('Select a room first');
  const target = document.getElementById('transferTarget').value.trim() || document.getElementById('channelSelect').value;
  if (!target) return status('Enter a channel or number');
  status('Transferring...');
  try {
    const r = await fetch('/transfer', { method: 'POST', headers: getHeaders(), body: JSON.stringify({ fromRoom: currentRoom, toChannel: target }) });
    const data = await r.json();
    status(data.ok ? ('Transfer via ' + data.mechanism) : (data.error || 'Transfer failed'));
    if (data.joinUrl) window.open(data.joinUrl, '_blank');
  } catch { status('Transfer failed'); }
}
async function loadChannels() {
  try {
    const r = await fetch('/channels', { headers: getHeaders() });
    allChannels = await r.json();
    const sel = document.getElementById('channelSelect');
    sel.innerHTML = allChannels.map(c => '<option value="'+c.name+'">' + c.name + (c.pinned ? ' ★' : '') + '</option>').join('');
    document.getElementById('pinnedList').innerHTML = allChannels.filter(c => c.pinned).map(c =>
      '<button class="channel-btn" onclick="document.getElementById(\'transferTarget\').value=\''+c.name+'\'">' + c.name + '</button>'
    ).join('') || '<div style="font-size:.8rem;color:#64748b">No pinned channels</div>';
  } catch {}
}
async function loadRecentRooms() {
  try {
    const r = await fetch('/channels/recent', { headers: getHeaders() });
    const rooms = await r.json();
    document.getElementById('recentRooms').innerHTML = rooms.map(rm =>
      '<div class="recent-item" onclick="selectRoom(\''+rm.name+'\')">'+rm.name+'</div>'
    ).join('') || '<div style="padding:.5rem 1.2rem;color:#94a3b8;font-size:.8rem">None</div>';
  } catch {}
}
async function loadRecentCalls() {
  try {
    const r = await fetch('/calls/recent', { headers: getHeaders() });
    const calls = await r.json();
    document.getElementById('recentCalls').innerHTML = calls.map(c =>
      '<div class="call-item" onclick="selectRoom(\''+(c.room||'')+'\')">' +
      (c.type||c.direction||'') + ' · ' + (c.room||'') + '<br><small>' + new Date(c.started_at).toLocaleString() + '</small></div>'
    ).join('') || '<div style="font-size:.8rem;color:#64748b">No recent calls</div>';
  } catch {}
}
async function pinSelected() {
  const name = document.getElementById('channelSelect').value;
  if (!name) return;
  await fetch('/channels/' + encodeURIComponent(name) + '/pin', { method: 'POST', headers: getHeaders() });
  loadChannels();
}
async function refreshRooms() {
  try {
    const r = await fetch('/presence', { headers: getHeaders() });
    const rooms = await r.json();
    document.getElementById('roomList').innerHTML = (rooms || []).map(rm => {
      let cls = 'idle';
      if (rm.room.endsWith('-hold')) cls = 'hold';
      else if (rm.room.includes('-sip-')) cls = 'sip';
      else if (allChannels.find(c => c.name === rm.room && c.pinned)) cls = 'n8n';
      else if (rm.participants > 0) cls = 'busy';
      return '<div class="room' + (rm.room === currentRoom ? ' active' : '') + '" onclick="selectRoom(\'' + rm.room + '\')">' +
        '<div class="dot ' + cls + '"></div><div class="info"><div class="name">' + rm.room + '</div><div class="meta">' + rm.participants + ' in room</div></div></div>';
    }).join('') || '<div style="padding:1rem;color:#94a3b8;font-size:.85rem">No rooms</div>';
  } catch { status('Could not load rooms'); }
}
async function selectRoom(room) {
  if (!room) return;
  currentRoom = room;
  document.getElementById('currentRoom').textContent = room;
  status('Loading ' + room);
  try {
    const tr = await fetch('/room/' + encodeURIComponent(room) + '/type', { headers: getHeaders() });
    const info = await tr.json();
    currentType = info.type;
    currentActions = info.actions || {};
    document.getElementById('callTypeBadge').textContent = 'Type: ' + currentType;
    document.getElementById('actionHint').textContent = currentType === 'sip'
      ? 'Hold = SIP mute · Transfer = SIP REFER'
      : 'Hold = WebRTC hold room · Transfer = WebRTC handoff';
  } catch { currentType = ''; }
  try {
    const r = await fetch('/chat/' + encodeURIComponent(room), { headers: getHeaders() });
    const msgs = await r.json();
    document.getElementById('chatArea').innerHTML = msgs.map(renderMsg).join('') || '<div style="color:#94a3b8;text-align:center;margin-top:2rem">No messages yet</div>';
  } catch { document.getElementById('chatArea').innerHTML = ''; }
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
      document.getElementById('chatArea').innerHTML += renderMsg({ from: 'You', message });
      document.getElementById('chatMsg').value = '';
      status('Sent');
    } else status(data.error || 'Send failed');
  } catch { status('Send failed'); }
}
async function uploadFile() {
  if (!currentRoom) return status('Select a room first');
  const file = document.getElementById('fileInput').files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  fd.append('room', currentRoom);
  fd.append('from', 'You');
  try {
    const r = await fetch('/chat/upload', { method: 'POST', headers: apiKey ? { 'x-api-key': apiKey } : {}, body: fd });
    const data = await r.json();
    if (data.ok) document.getElementById('chatArea').innerHTML += renderMsg({ from: 'You', url: data.url, filename: data.filename });
  } catch {}
  document.getElementById('fileInput').value = '';
}
async function lookupContact(phone) {
  if (!phone) return null;
  try {
    const r = await fetch('/contacts?q=' + encodeURIComponent(phone), { headers: getHeaders() });
    const rows = await r.json();
    return rows[0] || null;
  } catch { return null; }
}
async function checkInbound() {
  try {
    const r = await fetch('/inbound', { headers: getHeaders() });
    const events = await r.json();
    const latest = events[events.length - 1];
    if (latest && Date.now() - new Date(latest.ts).getTime() < 30000) {
      const c = await lookupContact(latest.participant);
      const name = c ? c.name : (latest.participant || 'Caller');
      const phone = c && c.phones && c.phones[0] ? c.phones[0] : (latest.participant || '');
      const email = c && c.emails && c.emails[0] ? c.emails[0] : '';
      const company = c && c.company ? c.company : '';
      const address = c && c.address ? c.address : '';
      document.getElementById('inboundCard').style.display = 'block';
      document.getElementById('inboundBody').innerHTML =
        '<div><b>' + name + '</b>' + (company ? ' · ' + company : '') + '</div>' +
        '<div style="font-size:.8rem;color:#64748b">' + phone + '</div>' +
        (email ? '<div style="font-size:.8rem">' + email + '</div>' : '') +
        (address ? '<div style="font-size:.8rem;color:#64748b">' + address + '</div>' : '') +
        '<div style="font-size:.75rem;color:#64748b;margin-top:.3rem">' + latest.room + '</div>';
    } else document.getElementById('inboundCard').style.display = 'none';
  } catch {}
}
loadChannels();
loadRecentRooms();
loadRecentCalls();
refreshRooms();
setInterval(refreshRooms, 10000);
setInterval(checkInbound, 4000);
setInterval(loadChannels, 15000);
setInterval(loadRecentRooms, 15000);
setInterval(loadRecentCalls, 20000);
</script>
</body></html>`);
});

app.post('/livekit/webhook', async (req, res) => {
  try {
    const event = await webhookReceiver.receive(req.body, req.get('Authorization'));
    const room = event.room?.name;
    const identity = event.participant?.identity;
    if (room) {
      await postWebhook(room, event.event, { participant: identity });
      if (event.event === 'participant_joined') {
        inboundEvents.push({ room, participant: identity, fromN8n: isAgentIdentity(identity), ts: new Date().toISOString() });
        if (inboundEvents.length > 20) inboundEvents.shift();
      }
    }
    res.sendStatus(200);
  } catch { res.sendStatus(400); }
});

app.post('/links', auth, async (req, res) => {
  const room = req.body.room || `${req.userId}-call-${uuid().slice(0, 6)}`;
  await ensureRoom(room);
  await upsertChannel(room, req.userId).catch(() => {});
  if (req.body.webhook) webhooks.set(room, req.body.webhook);
  const token = await createToken(room, req.body.identity || 'user', req.body.metadata || {});
  res.json({ room, url: `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}` });
});

app.get('/me/link', auth, async (req, res) => {
  const room = queueRoomFor(req.userId);
  await ensureRoom(room);
  const token = await createToken(room, 'agent-' + req.userId, { role: 'agent' });
  res.json({ room, url: `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}` });
});

app.post('/calls/outbound', auth, async (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ error: 'phone required' });
  const room = `${req.userId}-sip-${uuid().slice(0, 6)}`;
  const trunk = process.env.SIP_TRUNK_ID;
  if (!trunk) return res.status(400).json({ error: 'SIP_TRUNK_ID not set' });
  await ensureRoom(room);
  try {
    await sipClient.createSipParticipant(trunk, phone, room, { participantIdentity: 'sip-' + phone.replace(/\D/g, '') });
    await pool.query('INSERT INTO calls (room, direction, type, status) VALUES ($1, $2, $3, $4)', [room, 'outbound', 'sip', 'dialing']).catch(() => {});
    res.json({ room, status: 'dialing', phone });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/presence', auth, async (req, res) => {
  try {
    const rooms = await roomService.listRooms();
    const mine = rooms.filter(r => r.name.startsWith(req.userId + '-') || r.name === holdRoomFor(req.userId) || r.name === queueRoomFor(req.userId));
    const summary = await Promise.all(mine.map(async r => {
      await upsertChannel(r.name, req.userId).catch(() => {});
      return { room: r.name, participants: (await roomService.listParticipants(r.name)).length };
    }));
    const known = new Set(summary.map(s => s.room));
    const hold = holdRoomFor(req.userId);
    const queue = queueRoomFor(req.userId);
    if (!known.has(hold)) summary.push({ room: hold, participants: 0 });
    if (!known.has(queue)) summary.push({ room: queue, participants: 0 });
    const pinned = await pool.query('SELECT name FROM channels WHERE user_id = $1 AND pinned = true', [req.userId]);
    pinned.rows.forEach(p => { if (!known.has(p.name)) summary.push({ room: p.name, participants: 0 }); });
    res.json(summary);
  } catch {
    res.json([{ room: holdRoomFor(req.userId || 'default'), participants: 0 }]);
  }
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
  res.send(`<!DOCTYPE html><html><head><title>Join</title></head><body style="font-family:system-ui;padding:2rem"><h3>Joining...</h3><div id="status"></div>
<script type="module">
import { Room, RoomEvent } from 'https://cdn.jsdelivr.net/npm/livekit-client/+esm';
const params = new URLSearchParams(location.search);
const status = document.getElementById('status');
const room = new Room();
room.on(RoomEvent.Connected, () => { status.textContent = 'Connected to ' + params.get('room'); });
try { await room.connect('${lkUrl}', params.get('token')); } catch (e) { status.textContent = 'Error: ' + e.message; }
</script></body></html>`);
});

init().then(async () => {
  app.listen(PORT, () => console.log(JSON.stringify({ level: 'info', event: 'started', port: PORT })));
}).catch(err => {
  console.error(JSON.stringify({ level: 'error', event: 'startup_failed', error: err.message }));
  process.exit(1);
});
