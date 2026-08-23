import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const statusPath = path.join(repoRoot, '.agent/state/status.json');
const runtimePath = path.join(repoRoot, '.agent/state/runtime.json');
const indexPath = path.join(__dirname, 'index.html');
const port = Number(process.env.AGENT_DASHBOARD_PORT || 4177);

const send = (res, status, body, type = 'text/plain; charset=utf-8') => {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  });
  res.end(body);
};

const readOrEmpty = async (p) => {
  try {
    return await readFile(p, 'utf8');
  } catch {
    return '{}';
  }
};

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/api/status') {
      return send(res, 200, await readOrEmpty(statusPath), 'application/json; charset=utf-8');
    }
    if (req.url === '/api/runtime') {
      return send(res, 200, await readOrEmpty(runtimePath), 'application/json; charset=utf-8');
    }
    if (req.url === '/' || req.url === '/index.html') {
      return send(res, 200, await readFile(indexPath, 'utf8'), 'text/html; charset=utf-8');
    }
    return send(res, 404, 'Not found');
  } catch (err) {
    return send(res, 500, JSON.stringify({ error: err.message }), 'application/json; charset=utf-8');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Agent dashboard: http://localhost:${port}`);
});
