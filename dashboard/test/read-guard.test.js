'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const GUARD = path.join(__dirname, '..', 'read-guard.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rg-'));
const big = path.join(dir, 'big.txt');
const small = path.join(dir, 'small.txt');
fs.writeFileSync(big, 'x'.repeat(300 * 1024));
fs.writeFileSync(small, 'hi');
const mid = path.join(dir, 'mid.txt'); // above the 64 KB default
const png = path.join(dir, 'shot.PNG');
const pdf = path.join(dir, 'doc.pdf');
fs.writeFileSync(mid, 'x'.repeat(100 * 1024));
for (const f of [png, pdf]) fs.writeFileSync(f, Buffer.alloc(300 * 1024));
const run = (tool_input, env = {}) => spawnSync(process.execPath, [GUARD], { input: JSON.stringify({ tool_name: 'Read', tool_input }), env: { ...process.env, ...env }, encoding: 'utf8' });

test('read-guard denies a big file read without offset/limit', () => {
  const r = run({ file_path: big });
  assert.equal(r.status, 0);
  const o = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(o.permissionDecision, 'deny');
  assert.match(o.permissionDecisionReason, /^File is 300 KB\. Use Grep/);
});

test('read-guard allows limit/offset, small, missing files, a raised cap and SWARM_READ_GUARD=0', () => {
  for (const [ti, env] of [
    [{ file_path: big, limit: 50 }, {}],
    [{ file_path: big, offset: 10 }, {}],
    [{ file_path: small }, {}],
    [{ file_path: path.join(dir, 'nope') }, {}],
    [{ file_path: big }, { SWARM_READ_MAX_KB: '400' }],
    [{ file_path: big }, { SWARM_READ_GUARD: '0' }],
    [{ file_path: big, allow_large: true }, {}],
    [{ file_path: png }, {}],
    [{ file_path: pdf, pages: '1-3' }, {}],
  ]) {
    const r = run(ti, env);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '', JSON.stringify([ti, env]));
  }
  const bad = spawnSync(process.execPath, [GUARD], { input: 'not json', encoding: 'utf8' });
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
});

test('read-guard defaults to 64 KB and tells a whole-PDF read to use pages', () => {
  assert.match(JSON.parse(run({ file_path: mid }).stdout).hookSpecificOutput.permissionDecisionReason, /^File is 100 KB\./);
  const o = JSON.parse(run({ file_path: pdf }).stdout).hookSpecificOutput;
  assert.equal(o.permissionDecision, 'deny');
  assert.match(o.permissionDecisionReason, /^PDF is 300 KB\. Read it with `pages`/);
});
