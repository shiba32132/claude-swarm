#!/usr/bin/env node
// Picks the cloud environment for a new session: "connectors" (claude.ai connectors on) or "default" (lean).
// Connectors load only at session start, so Lead runs this before create_session.
//   node connector-route.js --text "<task or handoff text>" | --text-file <path> | --text - (stdin) [--transcript <path>] [--idle-min N]
// Prints one JSON line {env, connectors, matched, recentlyUsed}. Never throws; exit 0.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// Keywords (lowercase). Matched case-insensitively on word boundaries (Unicode-aware, optional plural "s").
const KEYWORDS = {
  Gmail: ['gmail', 'email', 'e-mail', 'mailbox', 'inbox', 'hộp thư', 'hop thu', 'hộp thư đến', 'thư điện tử', 'gửi thư', 'gui thu', 'soạn thư', 'soan thu', 'đọc thư', 'doc thu', 'trả lời thư', 'tra loi thu', 'draft reply', 'mail.google.com'],
  Google_Drive: ['google drive', 'drive folder', 'drive file', 'trên drive', 'tren drive', 'thư mục drive', 'tài liệu trên drive', 'tải lên drive', 'tai len drive', 'drive.google.com'],
  Google_Docs: ['google doc', 'tài liệu google', 'tai lieu google', 'docs.google.com/document'],
  Google_Sheets: ['google sheet', 'spreadsheet', 'bảng tính', 'bang tinh', 'docs.google.com/spreadsheets'],
  Google_Slides: ['google slide', 'slide deck', 'slides', 'presentation', 'làm slide', 'lam slide', 'bài thuyết trình', 'bai thuyet trinh', 'trình chiếu', 'trinh chieu', 'docs.google.com/presentation'],
  Higgsfield: ['higgsfield', 'tạo ảnh bằng ai', 'tạo video bằng ai', 'tao anh bang ai', 'tao video bang ai', 'generate image', 'generate video', 'ai video', 'ai image', 'avatar video', 'ảnh ai', 'video ai'],
  Cloudflare_Developer_Platform: ['cloudflare', 'workers kv', 'd1', 'r2 bucket', 'wrangler'],
  Claude_Docs: ['claude docs', 'tài liệu claude', 'tai lieu claude'],
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = Object.entries(KEYWORDS).map(([name, kws]) => [name, kws.map((k) => [k, new RegExp(`(?<![\\p{L}\\p{N}_-])${esc(k)}s?(?![\\p{L}\\p{N}_]|-[\\p{L}\\p{N}]|\\.(?:js|ts|py|json|md)\\b)`, 'iu')])]);

function route(text) {
  const connectors = [];
  const matched = [];
  for (const [name, pats] of PATTERNS) {
    for (const [kw, re] of pats) {
      if (re.test(String(text || ''))) {
        if (!connectors.includes(name)) connectors.push(name);
        matched.push(kw);
      }
    }
  }
  return { connectors, matched };
}

// Connector servers called in the last idleMin minutes in a transcript (reads the last ~4 MB only).
function used(transcriptPath, idleMin) {
  const out = new Set();
  try {
    const min = Number(idleMin) || Number(process.env.SWARM_CONNECTOR_IDLE_MIN) || 60;
    const cutoff = Date.now() - min * 60000;
    const fd = fs.openSync(transcriptPath, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, 4 * 1024 * 1024);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      const lines = buf.toString('utf8').split('\n');
      if (size > len) lines.shift(); // partial first line
      for (const line of lines) {
        if (!line.includes('"name":"mcp__')) continue;
        let e;
        try { e = JSON.parse(line); } catch { continue; }
        if (!(Date.parse(e.timestamp) >= cutoff) || e.type !== 'assistant' || !Array.isArray(e.message && e.message.content)) continue;
        for (const c of e.message.content) {
          const m = c && c.type === 'tool_use' && typeof c.name === 'string' && /^mcp__(.+?)__/.exec(c.name);
          if (m && m[1] !== 'claude-code-remote' && m[1] !== 'claude-artifacts' && !m[1].startsWith('plugin_')) out.add(m[1]);
        }
      }
    } finally { fs.closeSync(fd); }
  } catch { /* missing or unreadable transcript */ }
  return [...out];
}

// Newest transcript of the current project, as Claude Code names the dir (cwd, non-alphanumerics -> "-").
function newestTranscript() {
  try {
    const dir = path.join(os.homedir(), '.claude', 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f));
    return files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  } catch { return undefined; }
}

if (require.main === module) {
  try {
    const argv = process.argv.slice(2);
    const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
    let text = arg('--text');
    const tf = arg('--text-file');
    if (tf) text = fs.readFileSync(tf, 'utf8');
    else if (text === '-') text = fs.readFileSync(0, 'utf8');
    const { connectors, matched } = route(text);
    const t = arg('--transcript') || newestTranscript();
    const recentlyUsed = t ? used(t, arg('--idle-min')) : [];
    const env = connectors.length || recentlyUsed.length ? 'connectors' : 'default';
    console.log(JSON.stringify({ env, connectors, matched, recentlyUsed }));
  } catch {
    console.log(JSON.stringify({ env: 'default', connectors: [], matched: [], recentlyUsed: [] }));
  }
  process.exit(0);
}
module.exports = { route, used };
