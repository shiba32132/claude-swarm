# Handoff A: sửa read-guard
Goal: read-guard không chặn ảnh/PDF có tham số pages; hạ ngưỡng mặc định phù hợp context.
State: repo /home/user/claude-swarm, branch claude/modest-ritchie-3h58mz (chạy session trên nhánh riêng claude/swarm-a-read-guard), plan thoughts/shared/research/2026-12-19-swarm-audit.md (mục 3-4).
Decisions: ngưỡng đề xuất 64 KB; ảnh và PDF bỏ qua khi có pages. Bug đã xác nhận: chặn screenshot tester/ux.
Ruled out: tắt hẳn read guard — mất lớp bảo vệ context.
Next step: đọc dashboard/read-guard.js; thêm test cho ảnh/PDF có pages; sửa.
Verify: cd /home/user/claude-swarm && npm test (kỳ vọng 90+ pass, 0 fail).
Constraints: prChecks = npm test; diff nhỏ thì Lead tự review; không commit/push nếu chưa được người dùng duyệt; trả lời tiếng Việt.

Status (2026-12-19): DONE. Commit 3630e73, PR #29 merged into claude/modest-ritchie-3h58mz (not yet in main). npm test 91/91 pass. Nothing left.
