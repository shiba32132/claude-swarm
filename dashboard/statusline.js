#!/usr/bin/env node
// Claude Code status line: shows which swarm agents are busy right now.
// Example: ● Lead · Coder 1 · Coder 2  $1.24 today · localhost:7777   (nothing running: ○ swarm idle  $0.00 today · …)
'use strict';
const lib = require('./lib');

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    const { agents, tasks } = lib.buildState();
    const busy = agents.filter((a) => a.status === 'busy').map((a) => a.name);
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const today = tasks.filter((t) => t.start >= dayStart.getTime()).reduce((s, t) => s + (t.cost || 0), 0);
    const green = (s) => `\x1b[32m${s}\x1b[0m`, dim = (s) => `\x1b[2m${s}\x1b[0m`;
    const left = busy.length ? green('● ' + busy.join(' · ')) : dim('○ swarm idle');
    process.stdout.write(`${left}  ${dim(`$${today.toFixed(2)} today · localhost:${process.env.SWARM_DASH_PORT || 7777}`)}`);
  } catch {
    process.stdout.write('swarm');
  }
});
