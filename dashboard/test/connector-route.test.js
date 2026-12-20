'use strict';
// connector-route.js: keyword routing, recently-used connectors, CLI output.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { route, used } = require('../connector-route.js');

const SCRIPT = path.join(__dirname, '..', 'connector-route.js');
const names = (t) => route(t).connectors;

test('Vietnamese and English keywords hit', () => {
  assert.deepEqual(names('gửi email báo cáo qua gmail'), ['Gmail']);
  assert.deepEqual(names('Check my INBOX'), ['Gmail']);
  assert.ok(names('mở bảng tính doanh thu').includes('Google_Sheets'));
  assert.ok(names('make a presentation').includes('Google_Slides'));
  assert.deepEqual(names('tạo video bằng AI cho quảng cáo'), []); // Higgsfield removed (not used)
  assert.ok(names('deploy with wrangler to cloudflare').includes('Cloudflare_Developer_Platform'));
});

test('code talk does not hit', () => {
  assert.deepEqual(names('sửa lỗi stylesheet'), []);
  assert.deepEqual(names('add a docstring to the emailer module'), []);
});

test('code-ish and bare words do not hit', () => {
  for (const t of ['replace the hardware drive', 'make a slide transition css', 'fix the email-service module', 'mail_util.js and sheet music']) assert.deepEqual(names(t), [], t);
});

test('more Vietnamese/English hits', () => {
  assert.ok(names('check the mailbox').includes('Gmail'));
  assert.ok(names('đọc thư mới và trả lời thư').includes('Gmail'));
  assert.ok(names('mở tài liệu trên drive').includes('Google_Drive'));
  assert.ok(names('làm slide về dự án').includes('Google_Slides'));
});

test('URLs hit', () => {
  assert.ok(names('see https://docs.google.com/spreadsheets/d/abc').includes('Google_Sheets'));
  assert.ok(names('https://docs.google.com/presentation/d/x').includes('Google_Slides'));
  assert.ok(names('https://drive.google.com/file/d/x').includes('Google_Drive'));
});

test('used() honours idle window and ignores non-connector servers', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-cr-'));
  const f = path.join(dir, 't.jsonl');
  const line = (ago, tool) => JSON.stringify({ type: 'assistant', timestamp: new Date(Date.now() - ago * 60000).toISOString(), message: { content: [{ type: 'tool_use', name: tool }] } });
  fs.writeFileSync(f, [line(5, 'mcp__Gmail__search_threads'), line(120, 'mcp__Google_Drive__search_files'), line(1, 'mcp__claude-code-remote__list_sessions'), line(1, 'mcp__plugin_x_y__z')].join('\n') + '\n');
  assert.deepEqual(used(f, 60), ['Gmail']);
  const ts = new Date().toISOString();
  fs.writeFileSync(f, JSON.stringify({ type: 'user', timestamp: ts, message: { content: [{ type: 'tool_result', content: '{"name":"mcp__Gmail__x"}' }] } }) + '\n'
    + JSON.stringify({ type: 'attachment', timestamp: ts, attachment: { text: '"name":"mcp__Gmail__x"' } }) + '\n');
  assert.deepEqual(used(f, 60), []);
  fs.writeFileSync(f, [line(5, 'mcp__Gmail__search_threads'), line(120, 'mcp__Google_Drive__search_files'), line(1, 'mcp__claude-code-remote__list_sessions'), line(1, 'mcp__plugin_x_y__z')].join('\n') + '\n');
  assert.deepEqual(used(path.join(dir, 'missing.jsonl'), 60), []);
});

test('CLI prints one JSON line', () => {
  const run = (text) => JSON.parse(spawnSync(process.execPath, [SCRIPT, '--text', text, '--transcript', path.join(os.tmpdir(), 'none.jsonl')], { encoding: 'utf8' }).stdout);
  assert.equal(run('gửi email báo cáo qua gmail').env, 'connectors');
  assert.equal(run('sửa lỗi stylesheet').env, 'default');
  const tf = path.join(os.tmpdir(), `cr-${process.pid}.txt`);
  fs.writeFileSync(tf, 'send an email "quoted"');
  const r = spawnSync(process.execPath, [SCRIPT, '--text-file', tf, '--transcript', path.join(os.tmpdir(), 'none.jsonl')], { encoding: 'utf8' });
  assert.equal(JSON.parse(r.stdout).env, 'connectors');
  const si = spawnSync(process.execPath, [SCRIPT, '--text', '-', '--transcript', path.join(os.tmpdir(), 'none.jsonl')], { input: 'check gmail', encoding: 'utf8' });
  assert.equal(JSON.parse(si.stdout).env, 'connectors');
});
