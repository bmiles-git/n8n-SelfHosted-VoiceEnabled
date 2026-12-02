const express = require('express');
const { v4: uuid } = require('uuid');
const { pool, init } = require('./db');
const { createToken, ensureRoom, roomService } = require('./livekit');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
const API_KEY = process.env.AGENT_TOOL_API_KEY;

function auth(req, res, next) {
  if (!API_KEY) return next();
  const key = req.headers['x-api-key'] || req.query.api_key;
  if (key !== API_KEY) return res.status(401).json({ error: 'unauthorized' });
  next();
}

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Create link (short-lived or named room)
app.post('/links', auth, async (req, res) => {
  const { room: requestedRoom, identity, metadata = {}, webhook } = req.body;
  const room = requestedRoom || `call-${uuid().slice(0, 8)}`;
  const id = identity || `user-${uuid().slice(0, 8)}`;

  await ensureRoom(room);
  const token = await createToken(room, id, metadata);

  const url = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}`;

  await pool.query(
    `INSERT INTO calls (room, direction, type, status, metadata) VALUES ($1, 'inbound', 'webrtc', 'created', $2)`,
    [room, metadata]
  );

  res.json({ room, url, token });
});

// One-click direct / personal link
app.get('/me/link', auth, async (req, res) => {
  const room = process.env.PERSONAL_ROOM || 'my-queue';
  await ensureRoom(room);
  const token = await createToken(room, 'agent', { role: 'agent' });
  const url = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(room)}&token=${token}`;
  res.json({ room, url });
});

// CRM lookups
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

// Controls
app.post('/rooms/:room/participants/:identity/remove', auth, async (req, res) => {
  await roomService.removeParticipant(req.params.room, req.params.identity);
  res.json({ ok: true });
});

// Minimal join page
app.get('/join', (req, res) => {
  const lkUrl = process.env.LIVEKIT_URL || 'ws://localhost:7880';
  res.send(`<!DOCTYPE html>
<html><body>
<h3>Joining call...</h3>
<script type="module">
import { Room } from 'https://cdn.jsdelivr.net/npm/livekit-client/+esm';
const params = new URLSearchParams(location.search);
const room = new Room();
try {
  await room.connect('${lkUrl}', params.get('token'));
  document.body.innerHTML = '<p>Connected to room: ' + params.get('room') + '</p>';
} catch (e) {
  document.body.innerHTML = '<p>Failed: ' + e.message + '</p>';
}
</script>
</body></html>`);
});

init().then(() => {
  app.listen(PORT, () => {
    console.log(JSON.stringify({ level: 'info', event: 'started', port: PORT }));
  });
}).catch(err => {
  console.error(JSON.stringify({ level: 'error', event: 'startup_failed', error: err.message }));
  process.exit(1);
});
