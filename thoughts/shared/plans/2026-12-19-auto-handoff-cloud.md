# Tự handoff và chuyển phiên khi phiên dài (cloud), sub tự tìm Lead mới

Người dùng duyệt 2026-12-19: áp dụng cho **phiên cloud riêng** (Lead và các phiên sub do Lead tạo bằng `create_session`); phiên cũ **để nguyên** (không tự archive), chỉ báo link rồi dừng.

## Hiện tại
- `agents/lead.md:60`, `dashboard/lead-reminder.js:67`: phiên dài → chỉ **đề xuất** handoff, làm khi người dùng đồng ý.
- `skills/handoff/SKILL.md`: viết prompt handoff vào `thoughts/shared/plans/`.
- Phiên sub báo về `@parent` (người tạo ra nó). Nếu Lead đã chuyển phiên, `@parent` là phiên Lead cũ.

## Thiết kế
**Kích hoạt** (lead-reminder.js): khi phiên dài và `CLAUDE_CODE_REMOTE === 'true'` (cloud), câu nhắc đổi thành “tự handoff và chuyển phiên ở điểm dừng tự nhiên, theo skill `handoff` (mục Cloud)”. Local giữ nguyên: chỉ đề xuất (không mở được phiên tương tác mới từ local).

**Điều kiện an toàn** trước khi tự chuyển:
- Không giữa chừng: xong yêu cầu hiện tại, không có worker/agent nền đang chạy, không có câu hỏi đang chờ người dùng.
- Không mất việc: phiên mới clone repo từ đầu, nên thay đổi chưa push sẽ không sang. Nếu worktree bẩn hoặc có commit chưa push mà người dùng chưa cho push → **không tự chuyển**, hỏi người dùng một dòng (push rồi chuyển / để sau).
- Không cần commit file handoff: nội dung handoff đi thẳng trong `prompt` của `create_session` (vẫn ghi bản sao vào `thoughts/shared/plans/` cho phiên hiện tại).

**Cách chuyển** (skill `handoff`, mục mới “Cloud: tự chuyển phiên”):
1. Viết handoff (như skill hiện có). Thêm vào cuối: `Lead: <session id của Lead hiện tại>` (phiên Lead thì ghi chính nó cho tới khi phiên mới nhận), và với phiên Lead: danh sách phiên sub đang mở (`list_sessions children: true`, chỉ những phiên chưa xong).
2. `create_session` cùng repo (`source_url`), `source_revision` = nhánh đang làm (đã push), cùng môi trường/model (mặc định kế thừa), `prompt` = nội dung handoff + “Đọc kỹ và làm tiếp”.
3. Báo người dùng (một dòng, link phiên mới). Phiên sub: `send_message` cho Lead (“phiên <cũ> đã chuyển sang <mới>”).
4. Phiên Lead mới, khi nhận việc: `send_message` cho từng phiên sub trong danh sách: “Lead đã chuyển sang <id mới>; từ nay báo về id này”.
5. Phiên cũ dừng làm việc, không archive. Nếu sau đó nó vẫn nhận tin (ví dụ sub chưa biết Lead mới): chuyển tiếp tin cho phiên mới và trả lời người gửi id mới.

**Sub tìm Lead**: phiên sub báo về Lead theo thứ tự: id Lead mới nhất được báo trong hội thoại → `Lead:` trong prompt handoff → `@parent`. Phiên Lead cũ chuyển tiếp nên tin không bị mất kể cả khi sub chưa cập nhật.

## File cần sửa
- `dashboard/lead-reminder.js` (+ `dashboard/test/lead-reminder.test.js`): nhánh cloud cho câu nhắc.
- `skills/handoff/SKILL.md`: mục Cloud như trên.
- `agents/lead.md:60`: rule mới (cloud tự chuyển, local đề xuất; sub tìm Lead; phiên cũ chuyển tiếp).
- `CLAUDE.md` (khối conventions gốc, `install.js` chép vào `~/.claude/CLAUDE.md`): một dòng tương ứng.
- `README.md:82`: cập nhật mô tả.
- Không đụng `install.js`/lệnh hook.

## Giới hạn
- Phiên sub không tự biết mình là sub nếu không phải do `create_session` tạo (không có `@parent`): khi đó coi chính nó là Lead.
- Rule là hướng dẫn cho model, không phải cơ chế cứng: chỉ kiểm thử được phần hook (câu nhắc), phần còn lại kiểm bằng một lần chạy thật.
