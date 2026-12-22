# Swarm learnings (claude-swarm)

- When writing hook commands for Windows, do not wrap both the exe and the script in quotes: hooks run via `cmd /c`, which strips the first and last quote of a line holding more than two. Evidence: 2026-12-09, all 10 swarm hooks failed on a Windows laptop until the quotes were removed (PR #4, `install.js` `q()`).
- When drawing a swarm-board Pane, never put a `Box` inside a `Button`: older desktop apps refuse it ("holds strings and Text, not <Box>") and the pane stays empty, while `claude plugin test` on a newer build passes. Evidence: 2026-12-09, PR #3.
- When a plugin update does not show up in the desktop app, check `~/.claude/swarm/marketplace`: the app installs from that local copy, which only changes when `install.js` reruns (or the auto-update, every 15 min since 0.1.8). Evidence: 2026-12-09, Settings showed v0.1.6 while the app ran 0.1.5 code.
- When a plugin must load in every cloud session, install it from the cloud environment's Setup script, not only from a repo's SessionStart hook: repo hooks run only in sessions that have that repo attached. Evidence: 2026-12-10, a cloud session opened without claude-swarm had an empty `/home/user` and no cho-saigon until installed by hand.
- When a swarm-board theme style sets a message or tool row's colors over the backdrop, give it a nearly solid backgroundColor (≥ ~90% alpha): the desktop app drops translucent ones (70%/75%) back to its own colors without telling the mod, and `claude plugin test` can't catch it. Evidence: 2026-12-11, 0.4.1's lab reply glass and sticker box never drew on the desktop app.

### Lead tự viết handoff và tạo session mới, không hỏi trước
- Rule: When a session is long or a handoff is needed, Lead writes the handoff itself (skill `handoff`, files in `thoughts/shared/plans/`) and creates the new session (`create_session`) without asking first. Still: never commit or push to the base branch, never deploy; push only to the session's outcome branch.
- Evidence: user instruction, 2026-12-19: "Các phiên session về sau rule handoff sẽ là tự viết handoff và đẩy session mới khi cần thiết". Earlier rule (lead.md, hook text) said to only offer and wait for a yes.
- Scope: swarm Lead sessions, every environment (user, 2026-12-19: "Tự handoff và tạo new session ở mọi environment"). Local: new session opens in a new terminal in the same cwd (skill `handoff`, Auto move); lead.md, CLAUDE.md and the lead-reminder hook follow this rule.

### Hook text older than the rule
- Rule: When the lead-reminder hook says "offer a handoff and wait" but LEARNINGS/lead.md say Lead hands off itself, follow LEARNINGS: the installed hook can be an older version than the repo.
- Evidence: 2026-12-19, Lead kept offering a handoff from the old hook text after the user had already said to do it ("bảo rồi mà").

### Child session dừng khi việc của nó đã merge
- Rule: When a child session's PR is merged, Lead messages it to stop at once ("việc xong, không push thêm"); a merged branch can still receive pushes that no PR picks up.
- Evidence: 2026-12-19, C2 redid the "handoff everywhere" change and pushed d18e989 to claude/swarm-c-windows-slot after PR #32 merged, without the user's OK; it duplicated PR #33 and was dropped.

### Phiên mới tự archive phiên cũ
- Rule: When a new Lead/sub session gets the user's first real prompt (not the create_session seed or a system notice), it archives the old session (`archive_session`, id from the `Lead:` line) after reading the old one's pending notifications. Local (no archive_session): see the next entry.
- Evidence: user instruction, 2026-12-19 (typed in session_013thquHti1Hdp1vUa4vehg8): "Khi session mới nhận được prompt của tôi session cũ của session đó tự archived". Replaces "old session is not archived".

### Local handoff: close the old claude process by pid + start time
- Rule: When a local handoff's new session gets the user's first real prompt, close the old session's `claude` process with `old-session.js close <pid> <start>` (from the `Old process:` line the old session recorded); never by pid alone (pids get reused) and never the terminal window. Mismatch → tell the user in one line.
- Evidence: user, 2026-12-19: "Làm cách này" (approved closing the old local session by pid + start time).

### Windows hook commands: quote inside the path, never the whole path
- Rule: When a hook command path has spaces on Windows, quote only the spaces inside it (`C:/Program" "Files/nodejs/node.exe D:/my" "home/.../hook.js`), never the whole path: raw `cmd /c` strips the first and last quote of a line that starts with one.
- Evidence: 2026-12-19, CI job windows-install (node in C:\Program Files + profile with a space): raw `cmd /c` failed with whole-path quotes; with inner quotes 33/33 hook runs pass via raw cmd /c, cmd /s /c and Git Bash.

### Chỉ handoff khi phiên thật sự dài
- Rule: When deciding to hand off, check real context use first (`get_session` → `context_usage.used_tokens`, or the long-session reminder); hand off only when the reminder fires or usage is near the autocompact threshold, never just because the previous session handed off or a task (archiving) finished.
- Evidence: 2026-12-20, Lead main 7 handed off after 2 minutes at 140k/1M tokens (threshold 784k), saying "session đã dài"; the user asked why ("mới nhờ archived thôi mà session dài rồi à?").
- Rule: When you want claude.ai connectors on or off for a session, decide before the session starts (environment variable `ENABLE_CLAUDEAI_MCP_SERVERS` or the environment chosen in `create_session`); changing `~/.claude/settings.json` mid-session does nothing.
- Evidence: 2026-12-20, Lead main 9 set `disableClaudeAiConnectors: true` and later `deniedMcpServers: [Gmail]`; across 3 user turns ToolSearch still loaded the Gmail tools.
- Rule: When thinking of a separate cloud environment just to drop connectors, estimate the saving first; split only for a heavy connector (tens of k tokens, like Higgsfield ~35-40k). Light ones (Google, ~5-10k) are not worth a second setup script, missing secrets and wrong-pick restarts.
- Evidence: 2026-12-20, baseline ~145k with Higgsfield vs ~107k without; after Higgsfield was dropped, the user chose one environment (branch claude/connector-routing kept, not merged).

### Giới hạn lineage của session cloud
- Rule: When a cloud Lead hands off, check `get_session` → `lineage` (depth/limit) first; at depth = limit − 1 warn the user that the next handoff needs a session they open by hand; at the limit, write the handoff to `thoughts/shared/plans/` and give the user one sentence to paste into a new session (it restarts at depth 0).
- Evidence: 2026-12-20, Lead main 10 at depth 8/8: `create_session` refused ("cannot start sessions, or create, fire or re-arm routines and reminders. No user or organization setting changes this limit"), so no automatic handoff, not even via a scheduled task.

### Lead context: long lookups go to a worker
- Rule: When a lookup's raw output is long (session listings, logs, big files) and only the answer is needed, give it to a Sonnet worker for a summary, or filter it; never paste it into Lead's context.
- Evidence: 2026-12-20, Lead main 12: two `list_sessions` pages (~25-30k tokens) to find one game pushed context to ~170k; ~60 calls re-read it (7.6M cache-read tokens, $2.93) while the swarm prompt overhead was only ~3.8k per call (benchmark: $0.125 vs $0.123 per small task).

### Nghỉ → handoff ra file khi cache còn nóng
- Rule: When the user says they are stepping away, write the handoff only if conversation messages exceed ~40k, for a session they open by hand: local → a file plus one sentence to paste; cloud → the full text inline in the reply (an unpushed file is lost with the container). Below that, say "no handoff needed, continue here".
- Evidence: 2026-12-20, main 13: a cold-cache turn rewrites the whole ~100k context (~85k is fixed tools/prompt every session pays anyway), so a handoff only saves the message part; writing it after the cache expires pays twice. User approved: "Ừ thêm quy tắc nghỉ đi".

### Vòng sửa–build–đo trong trình duyệt (mô phỏng CAD)
- Rule: When probing an unknown JS object in a preview/browser (javascript_tool, evaluate), first return only its key names (`Object.keys`, one level), then return only the few numbers needed; never return whole objects or long JSON.
- Rule: When measuring a simulation in a hidden or background preview pane, jump straight to the step to measure (set state/time directly) instead of waiting for the animation: hidden panes throttle requestAnimationFrame.
- Evidence: 2026-12-10, session "Biscuit Joiner Accuracy Testing Fixture" (F62-178 sim): repeated blind probes (`F.G.find is not a function`, TypeError, then `Object.values`), ≥ 40 s each, long JSON results, context 180k; "Pane trình duyệt đang ẩn nên animation chạy rất chậm; tôi chuyển sang tua thẳng". The serial edit→build→measure loop gained nothing from workers; Lead did it inline, correctly.

### Trước khi mở PR: phạm vi và công cụ
- Rule: When about to open a PR, compare the diff with the request first: if the user asked to apply something to the product, the diff must change product code, not only mockups/docs; otherwise finish or ask before opening.
- Rule: When a task ends in a PR, check the PR tooling at the start (`gh`/`az` installed and logged in, or browser already signed in to GitHub/Azure DevOps); if missing, ask the user once up front instead of probing workarounds mid-task.
- Evidence: 2026-12-12..21, Tết theme chain (vn-tag SLP, Azure DevOps): PR 1786 held only a mockup HTML ("ủa chỉ có file html là s. áp dụng vào seasonal theme của slp"), then closed; no `az` CLI and the built-in browser was blocked at Microsoft sign-in ("chưa mở được PR"), waiting on "Đã đăng nhập"; 4 screenshots could not be attached.
