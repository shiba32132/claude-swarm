'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// A mod's tests can only import code files, so swarm-board keeps the parity fixtures as JS modules
// (`export default <JSON>`). They must carry exactly the data of the dashboard's originals.
const src = path.join(__dirname, 'fixtures');
const dst = path.join(__dirname, '..', '..', 'plugins', 'swarm-board', 'hooks', '__fixtures__');
const copy = (f) => {
  const text = fs.readFileSync(path.join(dst, f), 'utf8');
  return JSON.parse(text.slice(text.indexOf('export default ') + 'export default '.length));
};

test('swarm-board fixture copies match the dashboard fixtures', () => {
  assert.strictEqual(copy('parity.jsonl.js'), fs.readFileSync(path.join(src, 'parity.jsonl'), 'utf8'));
  assert.deepStrictEqual(copy('parity.expected.js'), JSON.parse(fs.readFileSync(path.join(src, 'parity.expected.json'), 'utf8')));
});
