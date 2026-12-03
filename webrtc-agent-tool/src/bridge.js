const { v4: uuid } = require('uuid');
const { pool } = require('./db');

const RING_TIMEOUT_MS = 25000;

async function getSettings(userId) {
  const { rows } = await pool.query('SELECT * FROM user_settings WHERE user_id = $1', [userId]);
  if (rows[0]) return rows[0];
  await pool.query('INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  return { user_id: userId, ring_ui: true, ring_cell: false, cell_number: null, max_paths: 3, voicemail_enabled: true };
}

async function activePathCount(userId) {
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM bridges WHERE user_id = $1 AND status IN ('ringing','answered')",
    [userId]
  );
  return rows[0].n;
}

async function createBridge({ userId, direction, caller, target, ensureRoom }) {
  const settings = await getSettings(userId);
  const active = await activePathCount(userId);
  if (active >= (settings.max_paths || 3)) {
    return { ok: false, error: 'all paths busy', active, max: settings.max_paths };
  }
  const room = `${userId}-bridge-${uuid().slice(0, 6)}`;
  await ensureRoom(room);
  const { rows } = await pool.query(
    `INSERT INTO bridges (user_id, room, direction, caller, target, status)
     VALUES ($1,$2,$3,$4,$5,'ringing') RETURNING *`,
    [userId, room, direction, caller || null, target || null]
  );
  return { ok: true, bridge: rows[0], settings };
}

async function answerBridge(id, userId) {
  const { rows } = await pool.query(
    `UPDATE bridges SET status = 'answered', answered_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'ringing' RETURNING *`,
    [id, userId]
  );
  return rows[0] || null;
}

async function declineBridge(id, userId) {
  const { rows } = await pool.query(
    `UPDATE bridges SET status = 'declined', ended_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'ringing' RETURNING *`,
    [id, userId]
  );
  return rows[0] || null;
}

async function timeoutToVoicemail(id) {
  const { rows } = await pool.query(
    `UPDATE bridges SET status = 'voicemail', ended_at = now()
     WHERE id = $1 AND status = 'ringing' RETURNING *`,
    [id]
  );
  const b = rows[0];
  if (!b) return null;
  const settings = await getSettings(b.user_id);
  if (settings.voicemail_enabled) {
    await pool.query(
      'INSERT INTO voicemails (user_id, bridge_id, caller, room) VALUES ($1,$2,$3,$4)',
      [b.user_id, b.id, b.caller, b.room]
    );
  }
  return b;
}

function scheduleTimeout(id) {
  setTimeout(() => timeoutToVoicemail(id).catch(() => {}), RING_TIMEOUT_MS);
}

module.exports = {
  getSettings,
  createBridge,
  answerBridge,
  declineBridge,
  timeoutToVoicemail,
  scheduleTimeout,
  RING_TIMEOUT_MS
};
