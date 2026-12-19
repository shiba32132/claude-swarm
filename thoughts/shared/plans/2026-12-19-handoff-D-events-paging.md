# Handoff D: GET /events phân trang theo timestamp
Goal: sự kiện spool trễ từ máy khác không bị bỏ sót.
State: repo /home/user/claude-swarm, nhánh riêng claude/swarm-d-events-paging, plan thoughts/shared/research/2026-12-19-swarm-audit.md (mục 5).
Decisions: queue-server/worker.js lọc GET /events?since=<ts>; sự kiện trễ có ts cũ nên bị bỏ qua. Đề xuất cursor theo thứ tự nhận, hoặc cửa sổ chồng lấn.
Ruled out: đồng bộ đồng hồ giữa các máy — không đáng tin.
Next step: đọc queue-server/worker.js và dashboard/sync.js; viết test tái hiện sự kiện trễ bị mất; sửa.
Verify: cd /home/user/claude-swarm && npm test (90+ pass).
Constraints: queue server dùng chung nhiều máy, API phải tương thích ngược; không deploy nếu chưa được duyệt; không commit/push nếu chưa được duyệt; trả lời tiếng Việt.
