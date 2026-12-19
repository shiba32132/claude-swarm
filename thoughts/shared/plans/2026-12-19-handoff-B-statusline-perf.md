# Handoff B: hiệu năng statusline và log sự kiện
Goal: statusline không đọc toàn bộ events.jsonl; thêm cơ chế cắt log.
State: repo /home/user/claude-swarm, nhánh riêng claude/swarm-b-statusline-perf, plan thoughts/shared/research/2026-12-19-swarm-audit.md (mục 1).
Decisions: statusline.js → lib.buildState() → allEvents() → readEvents() đọc toàn file (lib.js:55, :75). Đề xuất: statusline chỉ đọc đuôi (~2 MB); cắt events.jsonl khi vượt ngưỡng, giữ phần mới.
Ruled out: bỏ log sự kiện — dashboard và hàng đợi cần nó.
Next step: đọc lib.js (readEvents, allEvents, buildState, cancelWaiters ~262-280) và statusline.js; đo buildState với log 10 MB trước khi sửa.
Verify: cd /home/user/claude-swarm && npm test; đo statusline với log 100 MB (kỳ vọng dưới 0,5 s).
Constraints: hook không được làm treo session; prChecks = npm test; không commit/push nếu chưa được người dùng duyệt; trả lời tiếng Việt.
