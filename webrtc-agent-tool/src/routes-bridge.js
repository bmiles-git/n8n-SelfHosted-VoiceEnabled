const { pool } = require('./db');
const bridge = require('./bridge');

function mountBridgeRoutes(app, deps) {
  const { auth, ensureRoom, createToken, PUBLIC_BASE_URL, sipClient } = deps;

  app.get('/settings', auth, async (req, res) => {
    res.json(await bridge.getSettings(req.userId));
  });

  app.post('/settings', auth, async (req, res) => {
    const { ring_ui, ring_cell, cell_number, max_paths, voicemail_enabled } = req.body;
    await pool.query(
      `INSERT INTO user_settings (user_id, ring_ui, ring_cell, cell_number, max_paths, voicemail_enabled)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id) DO UPDATE SET
         ring_ui = EXCLUDED.ring_ui,
         ring_cell = EXCLUDED.ring_cell,
         cell_number = EXCLUDED.cell_number,
         max_paths = EXCLUDED.max_paths,
         voicemail_enabled = EXCLUDED.voicemail_enabled,
         updated_at = now()`,
      [req.userId, ring_ui !== false, !!ring_cell, cell_number || null, max_paths || 3, voicemail_enabled !== false]
    );
    res.json(await bridge.getSettings(req.userId));
  });

  app.post('/bridge/inbound', auth, async (req, res) => {
    const { caller, targetUser } = req.body;
    const userId = targetUser || req.userId;
    const result = await bridge.createBridge({ userId, direction: 'inbound', caller, ensureRoom });
    if (!result.ok) return res.status(409).json(result);
    bridge.scheduleTimeout(result.bridge.id);
    const settings = result.settings;
    let cell = null;
    if (settings.ring_cell && settings.cell_number && process.env.SIP_TRUNK_ID) {
      try {
        await sipClient.createSipParticipant(process.env.SIP_TRUNK_ID, settings.cell_number, result.bridge.room, {
          participantIdentity: 'cell-' + settings.cell_number.replace(/\D/g, '')
        });
        cell = settings.cell_number;
      } catch (e) { cell = 'failed: ' + e.message; }
    }
    const token = await createToken(result.bridge.room, 'agent-' + userId, { bridge: result.bridge.id });
    const joinUrl = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(result.bridge.room)}&token=${token}`;
    res.json({ ...result, joinUrl, cell });
  });

  app.post('/bridge/outbound', auth, async (req, res) => {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'phone required' });
    const result = await bridge.createBridge({ userId: req.userId, direction: 'outbound', target: phone, ensureRoom });
    if (!result.ok) return res.status(409).json(result);
    const trunk = process.env.SIP_TRUNK_ID;
    if (!trunk) return res.status(400).json({ error: 'SIP_TRUNK_ID not set', bridge: result.bridge });
    try {
      await sipClient.createSipParticipant(trunk, phone, result.bridge.room, {
        participantIdentity: 'sip-' + phone.replace(/\D/g, '')
      });
      await pool.query("UPDATE bridges SET status = 'answered', answered_at = now() WHERE id = $1", [result.bridge.id]);
      const token = await createToken(result.bridge.room, 'agent-' + req.userId, { bridge: result.bridge.id });
      const joinUrl = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(result.bridge.room)}&token=${token}`;
      res.json({ ok: true, bridge: result.bridge, joinUrl, mechanism: 'webrtc-with-sip-bridge' });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/bridge/ringing', auth, async (req, res) => {
    const { rows } = await pool.query(
      "SELECT * FROM bridges WHERE user_id = $1 AND status = 'ringing' ORDER BY created_at DESC LIMIT 5",
      [req.userId]
    );
    res.json(rows);
  });

  app.post('/bridge/:id/answer', auth, async (req, res) => {
    const b = await bridge.answerBridge(req.params.id, req.userId);
    if (!b) return res.status(404).json({ error: 'not ringing' });
    const token = await createToken(b.room, 'agent-' + req.userId, { bridge: b.id });
    const joinUrl = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(b.room)}&token=${token}`;
    res.json({ ok: true, bridge: b, joinUrl });
  });

  app.post('/bridge/:id/decline', auth, async (req, res) => {
    const b = await bridge.declineBridge(req.params.id, req.userId);
    if (!b) return res.status(404).json({ error: 'not ringing' });
    res.json({ ok: true, bridge: b });
  });

  app.get('/voicemails', auth, async (req, res) => {
    const { rows } = await pool.query(
      'SELECT * FROM voicemails WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20',
      [req.userId]
    );
    res.json(rows);
  });
}

module.exports = { mountBridgeRoutes };
