# Việc cần làm trên máy Windows (nhắc người dùng; làm chung với SolidWorks và SLP)

Nhánh: `claude/swarm-c-windows-slot`. Thiết kế: `thoughts/shared/plans/2026-12-19-windows-slot-liveness.md`.

1. Cập nhật swarm trên máy Windows (chạy lại `install.js` từ nhánh này, hoặc đợi auto-update sau khi merge).
2. Mở một phiên Claude Code, gửi một prompt bất kỳ. Kiểm tra `%USERPROFILE%\.claude\swarm\state\<sid>.cpid` có một số khác `0` và đúng PID của Claude Code (Task Manager → cột PID của `claude.exe`/`node.exe`).
   - Nếu là `0`: PowerShell bị chặn hoặc tiến trình cha có tên khác → ghi lại tên tiến trình cha của `cmd.exe` gửi cho Lead.
3. Prompt đầu tiên của phiên có chậm thấy rõ (> 1–2 s) không? Có cửa sổ PowerShell nào nháy lên không?
4. Crash: chạy một `coder` (nền hoặc thường), đóng hẳn cửa sổ terminal. Mở phiên khác, gọi `coder` → phải được nhận ngay, không phải chờ.
5. Không vượt: khi một `coder` đang chạy thật, gọi thêm `coder` từ phiên khác → phải xếp hàng; khi bị từ chối, lý do phải liệt kê agent đang giữ slot và số phút im lặng.
6. Dashboard/pane: agent im lặng ≥ 45 phút hiện dấu "stuck"; dừng nó bằng `TaskStop <id>` → slot được trả.
7. Lỗi "agent chạy nền nhưng không làm task": gửi cho Lead vài dòng `agent_start`/`agent_stop` của agent đó trong `%USERPROFILE%\.claude\swarm\events.jsonl`.
