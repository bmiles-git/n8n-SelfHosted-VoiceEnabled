// Mount these on the app in index.js
const { holdCall, transferCall } = require('./actions');

function mountActionRoutes(app, deps) {
  const { auth, ensureRoom, createToken, PUBLIC_BASE_URL, sipClient, roomService, roomClient } = deps;

  app.post('/hold', auth, async (req, res) => {
    const { room } = req.body;
    if (!room) return res.status(400).json({ error: 'room required' });
    const result = await holdCall({
      room,
      userId: req.userId,
      roomService,
      ensureRoom,
      createToken,
      PUBLIC_BASE_URL,
      sipClient
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/transfer', auth, async (req, res) => {
    const { fromRoom, toChannel, target } = req.body;
    const room = fromRoom;
    const dest = toChannel || target;
    if (!room) return res.status(400).json({ error: 'room required' });
    const result = await transferCall({
      room,
      target: dest,
      userId: req.userId,
      ensureRoom,
      createToken,
      PUBLIC_BASE_URL,
      sipClient,
      roomClient
    });
    res.status(result.ok ? 200 : 400).json(result);
  });
}

module.exports = { mountActionRoutes };
