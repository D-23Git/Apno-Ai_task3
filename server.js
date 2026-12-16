const http = require('http');
const fs = require('fs');
const path = require('path');
const { createStore } = require('./backend/db');
const { createApiHandler } = require('./backend/router');

/**
 * Loads key=value pairs from .env if present (without overriding existing env vars).
 */
function loadLocalEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const BLOCKED_PREFIXES = ['/backend', '/data', '/tests', '/api', '/package.json', '/package-lock.json', '/server.js', '/.env'];

function createAppServer(options = {}) {
  let storePromise = null;
  const getStore = () => {
    if (!storePromise) {
      storePromise = createStore(options).catch((err) => {
        storePromise = null;
        throw err;
      });
    }
    return storePromise;
  };

  const handleApi = createApiHandler(getStore);

  const server = http.createServer(async (req, res) => {
    try {
      const handledByApi = await handleApi(req, res);
      if (handledByApi) return;

      const urlObj = new URL(req.url, 'http://localhost');
      let reqPath = decodeURIComponent(urlObj.pathname);
      if (reqPath === '/') reqPath = '/index.html';
      if (reqPath === '/admin') reqPath = '/admin.html';

      if (BLOCKED_PREFIXES.some((prefix) => reqPath.toLowerCase().startsWith(prefix))) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found');
        return;
      }

      const resolvedPath = path.resolve(PUBLIC_ROOT, '.' + reqPath);
      if (!resolvedPath.startsWith(PUBLIC_ROOT)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      fs.readFile(resolvedPath, (err, content) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('404 Not Found');
          return;
        }
        const ext = path.extname(resolvedPath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content);
      });
    } catch (err) {
      console.error('Server error:', err);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  });

  server.getStore = getStore;
  return server;
}

if (require.main === module) {
  const server = createAppServer();
  server.listen(PORT, async () => {
    console.log(`The Daily Crust Full-Stack Server running at http://localhost:${PORT}/`);
    console.log(`Staff Admin Dashboard available at http://localhost:${PORT}/admin`);
    try {
      const store = await server.getStore();
      console.log(`Database engine: ${store.engine.toUpperCase()}`);
    } catch (err) {
      console.error('Database initialization warning:', err.message);
    }
  });
}

module.exports = { createAppServer };
