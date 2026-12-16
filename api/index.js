const { createStore } = require('../backend/db');
const { createApiHandler } = require('../backend/router');

// Reuse database store across warm Vercel serverless invocations
let cachedHandler = null;

function getHandler() {
  if (!cachedHandler) {
    const store = createStore();
    cachedHandler = createApiHandler(store);
  }
  return cachedHandler;
}

module.exports = async function handler(req, res) {
  const apiHandler = getHandler();
  return apiHandler(req, res);
};
