function callTypeFromRoom(room) {
  if (!room) return 'unknown';
  if (room.includes('-sip-') || room.startsWith('sip-')) return 'sip';
  if (room.endsWith('-hold')) return 'hold';
  if (room.endsWith('-queue')) return 'queue';
  return 'webrtc';
}

function allowedActions(type) {
  if (type === 'sip') {
    return {
      handoffWebRTC: false,
      holdWebRTC: false,
      sipTransfer: true,
      mute: true,
      chat: true
    };
  }
  if (type === 'webrtc' || type === 'queue') {
    return {
      handoffWebRTC: true,
      holdWebRTC: true,
      sipTransfer: false,
      mute: true,
      chat: true
    };
  }
  return { handoffWebRTC: false, holdWebRTC: false, sipTransfer: false, mute: true, chat: true };
}

module.exports = { callTypeFromRoom, allowedActions };
