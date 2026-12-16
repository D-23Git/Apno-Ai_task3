const { createStore } = require('../backend/db');
const { createApiHandler } = require('../backend/router');

let storePromise = null;

function getStore() {
  if (!storePromise) {
    storePromise = createStore().catch((err) => {
      storePromise = null;
      throw err;
    });
  }
  return storePromise;
}

const handleApi = createApiHandler(getStore);

module.exports = async function handler(req, res) {
  return handleApi(req, res);
};
