function callTypeFromRoom(room) {
  if (!room) return 'unknown';
  if (room.includes('-sip-') || room.startsWith('sip-')) return 'sip';
  if (room.endsWith('-hold')) return 'hold';
  if (room.endsWith('-queue')) return 'queue';
  return 'webrtc';
}

function allowedActions(type) {
  // Same buttons for both; backend chooses the mechanism
  if (type === 'sip') {
    return { hold: true, transfer: true, mechanism: 'sip', chat: true };
  }
  if (type === 'webrtc' || type === 'queue') {
    return { hold: true, transfer: true, mechanism: 'webrtc', chat: true };
  }
  return { hold: false, transfer: false, mechanism: 'none', chat: true };
}

module.exports = { callTypeFromRoom, allowedActions };
