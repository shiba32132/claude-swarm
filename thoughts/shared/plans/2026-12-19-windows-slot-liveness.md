# Windows: giải phóng slot khi agent đã chết (thiết kế, chưa sửa code)

Nguồn: handoff `2026-12-19-handoff-C-windows-slot.md`, audit `research/2026-12-19-swarm-audit.md` mục S2.

## Vấn đề (đã kiểm tra lại trong code)
- `dashboard/hook.js:43` — trên win32 `findClaudePid` trả `undefined`, nên `cpid` thiếu trong `lead_start`/`dispatch`/`agent_start` (`hook.js:266,279,296`).
- `dashboard/lib.js:148` — `pidAlive(undefined)` = true.
- `dashboard/queue-core.js:43,68` — `gone(e)` trên Windows chỉ còn “có `session_end` sau đó”; agent `running` chiếm slot tới `STALE_MS` = 6 h.
- Chỉ **agent đang chạy** là vấn đề: dispatch hết hạn sau 60 s (`RESERVE_MS`), waiter dùng `pid` thật của hook, lock có backstop 10 s.
- Hook hiện **không** chạy cho tool call của subagent (`install.js:128` matcher `Agent|Task`), nên log không có sự kiện nào của agent giữa `agent_start` và `agent_stop`. Một coder chạy 2 h hợp lệ trông y hệt một coder đã chết.

## Các phương án

| | Cách | Ưu | Nhược |
|---|---|---|---|
| A | Lấy cpid trên win32 (ông của hook: node ← cmd.exe ← Claude) qua PowerShell `Get-CimInstance Win32_Process` | Chính xác như Linux/mac, mọi thứ còn lại giữ nguyên | 0,3–1 s mỗi lần gọi (chưa đo), phải chạy đồng bộ vì cmd.exe thoát ngay; PID trên Windows tái sử dụng nhanh → `process.kill(pid,0)` có thể báo sống nhầm; phụ thuộc cách Claude Code bọc hook (cmd/Git Bash), không kiểm chứng được ở đây |
| B1 | Heartbeat bằng hook mới `PostToolUse` matcher `*` ghi `beat` | Tín hiệu thật theo từng agent | Mỗi tool call của mọi session spawn thêm một node (~100–200 ms trên Windows + antivirus), log phình to (P1 đã là vấn đề), đổi `install.js` → rủi ro Windows |
| **B2** | **Heartbeat thụ động: mtime của file transcript của agent** | Không thêm hook, không gọi process ngoài, một `fs.statSync` mỗi agent khi xét hàng đợi; Claude Code tự ghi transcript mỗi lượt model | Agent đứng yên lâu trong một tool (Bash 10 phút, chờ background task tới 2 h) không ghi gì → có thể bị coi là chết nhầm |
| C | Chỉ rút `STALE_MS` | Đơn giản | Đã loại (handoff): không giải quyết gốc, và giết cả agent dài hợp lệ |

**Đề xuất: B2**, chỉ áp dụng cho sự kiện **không có `cpid`** (tức Windows, hoặc khi `findClaudePid` thất bại). Linux/mac giữ nguyên kiểm tra pid. A để làm sau nếu B2 chưa đủ (có thể kết hợp: cpid + mtime để chống PID reuse).

Lý do chấp nhận nhược điểm của B2: báo chết nhầm chỉ gây **nhận thừa một agent** (vượt capacity tạm thời, tự hết khi agent kia dừng), còn hiện trạng là **chặn cứng 30 phút rồi từ chối**, kéo dài tới 6 h. Ngưỡng mặc định rộng (45 phút) để Bash 10 phút và phần lớn công việc không bị ảnh hưởng.

## Thiết kế chi tiết

### 1. Ghi đường dẫn transcript khi agent bắt đầu — `hook.js` (`SubagentStart`, ~dòng 296)
- Thêm `tp`: `h.agent_transcript_path` nếu có; nếu không, suy ra từ `h.transcript_path`: bỏ đuôi `.jsonl`, nối `subagents/agent-<aid>.jsonl` (dùng `path`, không ghép chuỗi `/`).
- **Đã kiểm chứng (Claude Code 2.1.353, Linux, 2026-12-19)**: mô tả hook trong binary ghi SubagentStart chỉ có `agent_id`, `agent_type` (SubagentStop mới có `agent_transcript_path`); một subagent thật ghi transcript tại `~/.claude/projects/<proj>/<sid>/subagents/agent-<aid>.jsonl`, đúng công thức trên. Chưa kiểm chứng trên Windows. Khi không tìm thấy file thì **coi là còn sống** (giữ hành vi cũ, không tệ hơn hiện tại).
- Không đổi lệnh hook, không đổi `install.js` → không đụng quoting `cmd /c`.

### 2. Kiểm tra liveness cục bộ — `lib.js` (`pidAlive`/`memoAlive`/`queueState`, dòng 147–154) — ĐÃ THAY THẾ (xem “Sửa đổi 2026-12-19” cuối file)
> Mục này đã bị mục “Sửa đổi 2026-12-19” thay thế; giữ lại chỉ để tham khảo.
```
alive(pid, e):
  if (pid) return pidAlive(pid)                       // như cũ
  if (e.ev !== 'agent_start' || !e.tp) return true     // như cũ
  mtime = max(stat(e.tp).mtimeMs, e.ts)                // file chưa có → e.ts
  return now - mtime < idleMs()                        // SWARM_AGENT_IDLE_S, mặc định 2700 (45 phút)
```
- Không trạng thái, tính lại mỗi lần: agent bị coi chết nhầm mà ghi tiếp transcript sẽ **tự được tính lại là bận**. Không cần sự kiện mới ở log cục bộ.
- `queue-core.js` **không đổi**: nó đã nhận `alive(pid, e)` theo từng event (`queue-core.js:43`). Giữ nguyên nguyên tắc “core không có fs”.
- Dashboard/pane dùng cùng `lib.queueState` nên tự hiển thị slot được giải phóng.

### 3. Hàng đợi dùng chung — `queue-server/worker.js` + `hook.js` (`flush`/`reap`) — ĐÃ THAY THẾ (xem “Sửa đổi 2026-12-19” cuối file)
> Mục này đã bị mục “Sửa đổi 2026-12-19” thay thế; giữ lại chỉ để tham khảo.
Server không stat được file của máy khác, nên dùng lại cơ chế `open` → `proc_gone` đang có:
- Server: reply thêm `openAgents`: `[{aid, ts}]` các `agent_start` **không cpid** của host người gọi còn đang chạy (cùng chỗ `openPids`, `worker.js:46-53`).
- Hook (`reap`, `hook.js:~175`): với mỗi aid trong `openAgents`, tìm `tp` trong log cục bộ, nếu idle quá ngưỡng thì gửi `{ev:'agent_lost', host, aids, ts}`.
- Core: thêm một nhánh nhỏ — `agent_lost` có `ts >= agent_start.ts` thì coi như `agent_stop` của aid đó (dùng chung cho local và Worker; local không phát sinh `agent_lost` nên không đổi hành vi). Đây là thay đổi duy nhất trong `queue-core.js` (~5 dòng).
- Khác local: `agent_lost` là “dính” — agent sống lại sau đó không tự chiếm lại slot trên server cho tới `agent_start` kế tiếp. Chấp nhận được (hậu quả: nhận thừa). Host khác vẫn có `SWARM_REMOTE_STALE_MS` 2 h như cũ.

### 4. Tài liệu
- README/docs: ghi biến `SWARM_AGENT_IDLE_S`, giới hạn (agent im lặng > 45 phút trên Windows có thể bị tính là đã dừng), cách thoát tay hiện có (`claude --resume`).
- Bump version swarm-board ở cả `plugins/swarm-board/.claude-plugin/plugin.json` và `.claude-plugin/marketplace.json` nếu file dashboard được đóng gói vào plugin (kiểm tra lúc làm).

## Test (mô phỏng crash; chạy được trên Linux vì điều kiện là “thiếu cpid”, không phải `process.platform`)
1. `queue.test.js` — **crash mô phỏng Windows**: ghi thẳng `agent_start` cho `coder` **không có `cpid`**, có `tp` trỏ tới file tạm; `fs.utimesSync` lùi mtime 1 h; không có `agent_stop`/`session_end`. Gọi hook `PreToolUse` coder với `SWARM_QUEUE_MAX_WAIT_S=1` → phải được **dispatch ngay**, không `queued`.
2. Cùng kịch bản nhưng mtime mới (agent còn sống, đang làm việc) → phải `queued` rồi bị từ chối sau 1 s (capacity 1 vẫn được tôn trọng).
3. Tự hồi phục: mtime cũ → slot trống; `utimes` về hiện tại → `lib.queueState('coder').busy === 1` lại.
4. Có `cpid` còn sống + transcript cũ → vẫn bận (Linux/mac không đổi hành vi). Không `tp` / file không tồn tại → vẫn bận tới 6 h (không tệ hơn hiện tại).
5. `queue-core.test.js`: `agent_lost` sau `agent_start` giải phóng slot; `agent_lost` cũ hơn một `agent_start` mới (agent resume) không giải phóng.
6. `queue-server.test.js` / `queue-remote.test.js`: reply có `openAgents` chỉ cho host người gọi và chỉ agent không cpid; hook với transcript cũ gửi `agent_lost`, admit tiếp theo trả `go`.
7. `hook-robust.test.js`: `SubagentStart` ghi `tp` (từ `agent_transcript_path`, và dạng suy ra từ `transcript_path`).

## Giới hạn (không chạy được Windows ở đây)
- Chưa kiểm chứng trên Windows: payload `SubagentStart` có `agent_transcript_path` không; đường dẫn `subagents/agent-<id>.jsonl`; Claude Code có flush transcript đều đặn trong lúc agent chạy (mtime cập nhật thật) không; `fs.statSync` trên file đang mở ghi bởi tiến trình khác (Windows cho phép, nhưng mtime có thể trễ do cache NTFS — cần thử).
- Cần một lần thử thật trên Windows: chạy `coder` dài, đóng cửa sổ terminal, gọi `coder` từ session khác sau ngưỡng → phải được nhận. Và chạy một coder thật > 45 phút có Bash dài để xem có bị coi chết nhầm không.
- Agent chờ background task (tới 2 h) hoặc Bash dài không ghi transcript → có thể bị coi chết sớm trên Windows; giảm bằng cách tăng `SWARM_AGENT_IDLE_S`.

## Phạm vi ước tính
`lib.js` ~15 dòng, `hook.js` ~15 dòng (tp + reap), `queue-core.js` ~5, `worker.js` ~15, test ~120 dòng. Đụng hook và Windows-sensitive → theo `.claude/CLAUDE.md` cần `reviewer` (sonnet, Axis: both) trước khi push. Giao `coder` (đụng queue + remote, nhiều file).

## Câu hỏi cho người dùng
1. Chấp nhận đánh đổi “có thể nhận thừa agent khi một agent im lặng > 45 phút trên Windows” để đổi lấy hết kẹt 6 h? (đề xuất: có, ngưỡng 45 phút, chỉnh được bằng env)
2. Làm cả phần hàng đợi dùng chung (mục 3) trong đợt này, hay chỉ local trước? (đề xuất: local trước, mục 3 đợt sau — Worker đã có `SWARM_REMOTE_STALE_MS` 2 h cho máy khác)

## Sửa đổi 2026-12-19 (người dùng duyệt): KHÔNG BAO GIỜ vượt số agent
Thay thế mục 2 và đánh đổi “nhận thừa” ở trên.
- **Bỏ** quy tắc “transcript im lặng > N phút thì trả slot”. Slot chỉ được trả khi chắc chắn agent đã dừng (agent_stop, session_end, hoặc Claude Code pid đã chết). Sai sót chỉ được phép theo hướng giữ slot lâu hơn.
- **PID trên Windows**: `findClaudePid` trên win32 chạy PowerShell một lần cho mỗi tiến trình Claude Code (`-NoProfile -NonInteractive -EncodedCommand`, base64 UTF-16LE để tránh mọi vấn đề quoting; `windowsHide`, timeout ngắn), đi ngược từ `process.ppid` qua cmd.exe/bash.exe/sh.exe/powershell.exe/pwsh.exe tới tiến trình đầu tiên không phải shell. Kết quả lưu theo sid trong STATE_DIR; đọc lại nếu pid đó còn sống, tính lại nếu đã chết (resume). Mọi lỗi → undefined (hành vi cũ: giữ slot).
- **Agent treo (còn sống, không làm gì)**: không tự trả slot. Khi lời gọi bị từ chối vì hết slot, lý do từ chối nêu các agent cùng role đang chiếm slot cùng thời gian transcript im lặng (từ `tp`), và hướng dẫn dừng bằng `TaskStop <agentId>` (agent trong cùng session) hoặc báo người dùng (session khác). Agent dừng thật → `agent_stop` → slot trả.
- `tp` vẫn được ghi (chỉ log local, không gửi server).
- Chưa rõ nguyên nhân lỗi “agent chạy nền không làm task”: cần dòng `agent_start`/`agent_stop` thật từ máy Windows để tìm gốc.
- Sau review: chỉ nhận tổ tiên tên claude.exe/node.exe/bun.exe (đi qua shell; gặp tiến trình khác → unknown, giữ slot); PowerShell chạy bằng đường dẫn tuyệt đối dưới %SystemRoot%; lookup thất bại được cache 10 phút.
