const { callTypeFromRoom } = require('./call-types');

async function holdCall({ room, userId, roomService, ensureRoom, createToken, PUBLIC_BASE_URL, sipClient }) {
  const type = callTypeFromRoom(room);
  if (type === 'sip') {
    // SIP hold: mute the SIP participant in the room
    const parts = await roomService.listParticipants(room);
    const sipPart = parts.find(p => (p.identity || '').startsWith('sip-')) || parts[0];
    if (!sipPart) return { ok: false, error: 'No participant to hold', type };
    // Mute published audio tracks
    for (const t of (sipPart.tracks || [])) {
      if (t.type === 'AUDIO' || t.source === 'MICROPHONE') {
        await roomService.mutePublishedTrack(room, sipPart.identity, t.sid, true).catch(() => {});
      }
    }
    return { ok: true, mechanism: 'sip-mute', type, participant: sipPart.identity };
  }
  // WebRTC hold: hand to user's hold room
  const holdRoom = `${userId}-hold`;
  await ensureRoom(holdRoom);
  const token = await createToken(holdRoom, 'hold-' + userId, { source: 'hold', from: room });
  const joinUrl = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(holdRoom)}&token=${token}`;
  return { ok: true, mechanism: 'webrtc-hold-room', type, holdRoom, joinUrl };
}

async function transferCall({ room, target, userId, ensureRoom, createToken, PUBLIC_BASE_URL, sipClient, roomClient }) {
  const type = callTypeFromRoom(room);
  if (type === 'sip') {
    if (!target) return { ok: false, error: 'SIP transfer requires a target number or SIP URI', type };
    const parts = await sipClient.listSipParticipants ? null : null;
    // Use transferSipParticipant if available
    const identity = 'sip-' + String(target).replace(/\D/g, '');
    try {
      if (typeof sipClient.transferSipParticipant === 'function') {
        await sipClient.transferSipParticipant(room, identity, target, { playDialtone: false });
        return { ok: true, mechanism: 'sip-refer', type, target };
      }
      return { ok: false, error: 'SIP transfer not available on this LiveKit build', type };
    } catch (e) {
      return { ok: false, error: e.message, type };
    }
  }
  // WebRTC transfer: handoff with join link
  if (!target) return { ok: false, error: 'WebRTC transfer requires a channel name', type };
  await ensureRoom(target);
  const token = await createToken(target, 'agent-' + userId, { source: 'transfer', from: room });
  const joinUrl = `${PUBLIC_BASE_URL}/join?room=${encodeURIComponent(target)}&token=${token}`;
  const payload = { type: 'handoff', callType: type, from: room, to: target, joinUrl, ts: new Date().toISOString() };
  try {
    await roomClient.sendData(target, Buffer.from(JSON.stringify(payload)), 'reliable');
  } catch (e) {}
  return { ok: true, mechanism: 'webrtc-handoff', type, joinUrl, target };
}

module.exports = { holdCall, transferCall };
