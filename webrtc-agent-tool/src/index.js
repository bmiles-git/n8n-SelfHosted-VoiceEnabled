const express = require('express');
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

app.get('/health', (req, res) => res.json({ status: 'ok' }));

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

// CRM endpoints (unchanged)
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

// Simple hold audio placeholder
app.get('/hold.mp3', (req, res) => {
  res.status(204).end(); // replace with real file later
});

init().then(() => {
  app.listen(PORT, () => {
    console.log(JSON.stringify({ level: 'info', event: 'started', port: PORT }));
  });
}).catch(err => {
  console.error(JSON.stringify({ level: 'error', event: 'startup_failed', error: err.message }));
  process.exit(1);
});
