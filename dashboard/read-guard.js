#!/usr/bin/env node
// PreToolUse hook for Read: denies reading a big file in full (no offset/limit) so it can't flood the context.
// Limit: SWARM_READ_MAX_KB (default 256). SWARM_READ_GUARD=0 disables. Any error -> allow (prints nothing).
'use strict';
const fs = require('fs');

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    if (process.env.SWARM_READ_GUARD === '0') return;
    const ti = JSON.parse(input).tool_input || {};
    if (ti.offset != null || ti.limit != null || !ti.file_path) return;
    const max = Number(process.env.SWARM_READ_MAX_KB) || 256;
    const kb = Math.round(fs.statSync(ti.file_path).size / 1024);
    if (kb <= max) return;
    process.stdout.write(JSON.stringify({ hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `File is ${kb} KB. Use Grep to find the part you need, then Read with offset/limit (or set SWARM_READ_MAX_KB).`,
    } }));
  } catch { /* allow */ }
});
