#!/usr/bin/env node
// Local swarm dashboard: http://localhost:7777 (SWARM_DASH_PORT to change). Read-only, localhost only.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const PORT = Number(process.env.SWARM_DASH_PORT || 7777);
const HTML = path.join(__dirname, 'index.html');

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/state') {
    let body;
    try { body = JSON.stringify(lib.buildState(), (k, v) => (k === 'tp' ? undefined : v)) /* tp: a local path, never served */; } catch (e) { res.writeHead(500); return res.end(String(e)); }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(body);
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return fs.createReadStream(HTML).pipe(res);
  }
  res.writeHead(404); res.end('not found');
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') process.exit(0); // already running
  console.error(e); process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Swarm dashboard: http://localhost:${PORT}`));
