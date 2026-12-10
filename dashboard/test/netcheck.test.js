'use strict';
// netcheck.js: per-host report and exit code, without network (unresolvable host, closed local port).
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');

test('reports FAIL per host with the reason and exits 1', () => {
  const env = { ...process.env, NETCHECK_TIMEOUT_MS: '2000' };
  delete env.HTTPS_PROXY; delete env.https_proxy;
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'netcheck.js'), 'nothing.invalid', '127.0.0.1:9'], { env, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL nothing\.invalid .*ENOTFOUND/);
  assert.match(r.stdout, /FAIL 127\.0\.0\.1:9 .*ECONNREFUSED/);
  assert.match(r.stdout, /0\/2 reachable/);
});
