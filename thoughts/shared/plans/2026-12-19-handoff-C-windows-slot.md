# Handoff C: slot Windows bị giữ 6 giờ (thiết kế, chưa sửa code)
Goal: thiết kế cách nhận biết agent đã chết trên Windows để giải phóng slot sớm.
State: repo /home/user/claude-swarm, nhánh riêng claude/swarm-c-windows-slot, plan thoughts/shared/research/2026-12-19-swarm-audit.md (mục 3).
Decisions: trên win32 findClaudePid trả undefined (dashboard/hook.js), pidAlive(undefined) coi là còn sống (dashboard/lib.js:148), slot giữ tới 6 giờ khi session crash.
Ruled out: chỉ đổi thời gian chờ — không giải quyết gốc rễ.
Next step: đề xuất heartbeat hoặc thời gian không có sự kiện theo từng agent, xét ảnh hưởng queue-core.js và queue-server/worker.js. Ghi vào thoughts/shared/plans/2026-12-19-windows-slot-liveness.md. Chưa sửa code.
Verify: đề xuất có test mô phỏng crash; ghi rõ giới hạn vì không chạy được Windows.
Constraints: hook phải giữ Windows hoạt động; không commit/push nếu chưa được người dùng duyệt; trả lời tiếng Việt.
