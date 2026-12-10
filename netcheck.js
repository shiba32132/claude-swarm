#!/usr/bin/env node
// Network check for a company network (no admin, no dependencies): can this machine reach the hosts the
// swarm needs? Per host: DNS -> TCP/TLS -> HTTP status, plus who issued the TLS certificate (a company
// proxy that inspects HTTPS shows up as an unexpected issuer).
//   node netcheck.js                       default hosts
//   node netcheck.js my.host.com:8443 ...   extra hosts (e.g. the Oracle server once it exists)
// Honors HTTPS_PROXY / https_proxy (http://[user:pass@]host:port) like Claude Code does.
'use strict';
const dns = require('dns').promises;
const net = require('net');
const tls = require('tls');

const DEFAULT = ['github.com', 'api.github.com', 'api.anthropic.com', 'claude.ai', 'registry.npmjs.org',
  'cloud.oracle.com', 'www.cloudflare.com', 'example.com'];
const TIMEOUT = Number(process.env.NETCHECK_TIMEOUT_MS) || 8000;
const proxyEnv = process.env.HTTPS_PROXY || process.env.https_proxy || '';

const withTimeout = (p, what) => Promise.race([p,
  new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), TIMEOUT).unref())]);

// A raw socket to host:port, directly or through the proxy's CONNECT.
function rawSocket(host, port) {
  if (!proxyEnv) return withTimeout(new Promise((res, rej) => {
    const s = net.connect(port, host, () => res(s)).on('error', rej);
  }), 'TCP');
  const u = new URL(proxyEnv);
  const auth = u.username ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64')}\r\n` : '';
  return withTimeout(new Promise((res, rej) => {
    const s = net.connect(Number(u.port) || 80, u.hostname, () => s.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}\r\n`));
    s.on('error', rej).once('data', (d) => {
      const line = d.toString().split('\r\n')[0];
      if (/^HTTP\/1\.[01] 200/.test(line)) res(s); else { s.destroy(); rej(new Error(`proxy refused: ${line}`)); }
    });
  }), 'proxy CONNECT');
}

async function check(target) {
  const [host, p] = target.split(':');
  const port = Number(p) || 443;
  const r = { host: target, dns: '-', tls: '-', issuer: '-', http: '-', ok: false };
  try {
    if (!proxyEnv) r.dns = (await withTimeout(dns.lookup(host), 'DNS')).address; else r.dns = 'via proxy';
    const raw = await rawSocket(host, port);
    const s = await withTimeout(new Promise((res, rej) => {
      const t = tls.connect({ socket: raw, servername: host, rejectUnauthorized: false }, () => res(t)).on('error', rej);
    }), 'TLS');
    const cert = s.getPeerCertificate();
    r.issuer = (cert.issuer && (cert.issuer.O || cert.issuer.CN)) || '?';
    r.tls = s.authorized ? 'ok' : `untrusted (${s.authorizationError})`;
    r.http = await withTimeout(new Promise((res, rej) => {
      s.once('data', (d) => res(d.toString().split('\r\n')[0].split(' ')[1] || '?')).on('error', rej);
      s.write(`HEAD / HTTP/1.1\r\nHost: ${host}\r\nUser-Agent: netcheck\r\nConnection: close\r\n\r\n`);
    }), 'HTTP');
    s.destroy();
    r.ok = s.authorized; // any HTTP status means the host is reachable; 403 from a proxy page shows as untrusted TLS
  } catch (e) {
    r.error = (e.code ? `${e.code} ` : '') + e.message;
  }
  return r;
}

(async () => {
  const hosts = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;
  console.log(`Node ${process.version}, ${process.platform}; proxy: ${proxyEnv ? new URL(proxyEnv).host : 'none'}\n`);
  const results = await Promise.all(hosts.map(check));
  for (const r of results) {
    console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.host.padEnd(22)} dns=${r.dns} tls=${r.tls} http=${r.http} issuer=${r.issuer}${r.error ? `  error: ${r.error}` : ''}`);
  }
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} reachable.${bad && !proxyEnv ? ' If everything fails, the network may need a proxy: set HTTPS_PROXY and run again.' : ''}`);
  process.exitCode = bad ? 1 : 0;
})();
