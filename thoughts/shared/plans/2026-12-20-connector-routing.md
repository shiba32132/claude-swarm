# Connector routing by keyword (choose the cloud environment per session)

Why: claude.ai connectors (Gmail, Drive, Docs, Sheets, Slides, Higgsfield, Cloudflare...) add tool names + long server instructions to every turn (cache read). They load only at session start; changing settings mid-session does nothing (LEARNINGS 2026-12-20). So Lead picks the environment when it creates a session:
- Default (`ENABLE_CLAUDEAI_MCP_SERVERS=false`): lean, no connectors.
- "claude-swarm Connectors" (env_018eJh88H5RywhGP59Wq4Drn): connectors on.

## Deliverables
1. `dashboard/connector-route.js` (CLI + `module.exports`, no deps, CommonJS like the other dashboard files, Windows-safe paths):
   - `route(text)` → `{ connectors: [names], matched: [keywords] }`. Broad keyword table per connector, case-insensitive, Vietnamese (with and without diacritics where not ambiguous) + English, plus URLs/file types. At least:
     - Gmail: gmail, email, e-mail, mail, inbox, hộp thư, thư điện tử, gửi thư, soạn thư, draft reply, `mail.google.com`
     - Drive: drive, google drive, thư mục drive, `drive.google.com`, tải lên drive
     - Docs: google doc(s), tài liệu google, `docs.google.com/document`
     - Sheets: sheet(s), spreadsheet, bảng tính, google sheet, `docs.google.com/spreadsheets`
     - Slides: slide(s), presentation, bài thuyết trình, trình chiếu, `docs.google.com/presentation`
     - Higgsfield: higgsfield, tạo ảnh/video bằng AI, generate image/video, ai video, ai image, avatar video, ảnh AI, video AI
     - Cloudflare_Developer_Platform: cloudflare, workers kv, d1, r2 bucket, wrangler
     - Claude_Docs: "claude docs", tài liệu claude
     Word-boundary matching so "email" ≠ "emailer"-type false positives where practical; "mail" must not match inside "gmail" double-count (fine to dedupe). Avoid bare ambiguous short words that fire on code talk (e.g. "doc", "sheet" alone inside "stylesheet" must NOT match → use word boundaries).
   - `used(transcriptPath, idleMin)` → connector server names whose tools (`"name":"mcp__<Server>__...`) were called in the transcript within the last `idleMin` minutes (entry `timestamp`), default `SWARM_CONNECTOR_IDLE_MIN` or 60. Ignore non-connector servers: `claude-code-remote`, names starting `plugin_`, `claude-artifacts`. Read the file tail only (last ~4 MB) — transcripts can be large.
   - CLI: `node connector-route.js --text "<task or handoff text>" [--transcript <path>] [--idle-min N]` prints one JSON line `{ "env": "connectors"|"default", "connectors": [...], "matched": [...], "recentlyUsed": [...] }`. env = connectors when text matches OR recentlyUsed is non-empty. Without `--transcript`, use the newest `*.jsonl` under `~/.claude/projects/<cwd slug>/` if present (slug = cwd with every non-alphanumeric char replaced by `-`, as Claude Code does); missing → recentlyUsed []. Never throws; exit 0.
2. `install.js`: also copy `connector-route.js` into the app dir in the `if (REMINDER)` block next to lead-reminder.js (board install already copies all dashboard/*.js). No hook registration.
3. `dashboard/test/connector-route.test.js` (node:test): Vietnamese + English hits, `stylesheet`/`docstring` no-hit, URL hits, `used()` with a temp transcript (one recent mcp__Gmail__ call → used; one 2 h old with idle 60 → not used; mcp__claude-code-remote__ ignored), CLI prints valid JSON.
4. `agents/lead.md` (keep it short, ≤ 3 lines added) + `skills/handoff/SKILL.md` Auto move step 2: in cloud, before `create_session` (handoff or child session), run `node ~/.claude/swarm/app/connector-route.js --text "<the prompt you will send>"` and pass `environment_id`: env "claude-swarm Connectors" (look up by name with `list_environments`) when it says `connectors`, else the Default environment. Unused connectors drop at the next session that way.
