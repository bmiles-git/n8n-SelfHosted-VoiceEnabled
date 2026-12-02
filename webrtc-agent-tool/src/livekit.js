const { AccessToken, RoomServiceClient } = require('livekit-server-sdk');

const livekitHost = process.env.LIVEKIT_URL || 'ws://127.0.0.1:7880';
const apiKey = process.env.LIVEKIT_API_KEY;
const apiSecret = process.env.LIVEKIT_API_SECRET;

const roomService = new RoomServiceClient(livekitHost, apiKey, apiSecret);

function createToken(room, identity, metadata = {}) {
  const at = new AccessToken(apiKey, apiSecret, {
    identity,
    metadata: JSON.stringify(metadata),
  });
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true });
  return at.toJwt();
}

async function ensureRoom(room) {
  try {
    await roomService.createRoom({ name: room });
  } catch (e) {
    // room may already exist
  }
}

module.exports = { createToken, ensureRoom, roomService };
