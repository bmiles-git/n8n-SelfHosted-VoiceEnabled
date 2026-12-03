// Call this once from index.js after app and auth exist:
// const { mountBridgeRoutes } = require('./routes-bridge');
// mountBridgeRoutes(app, { auth, ensureRoom, createToken, PUBLIC_BASE_URL, sipClient });

const { mountBridgeRoutes } = require('./routes-bridge');

function install(app, deps) {
  mountBridgeRoutes(app, deps);
}

module.exports = { install };
