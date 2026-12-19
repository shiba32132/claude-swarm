# Handoff: Lead (session main mới)
Goal: Điều phối swarm cho repo claude-swarm và các workflow của người dùng (SolidWorks: 18Ga, Cable Puller, report harness; SLP web/UI trên Azure; theme; dựng 3D và render). Mục tiêu: output nhanh, chính xác, token tối thiểu.
State: repo /home/user/claude-swarm (cloud: source_revision claude/modest-ritchie-3h58mz), base branch claude/modest-ritchie-3h58mz (đã có: ngưỡng handoff 600 KB, prReview phân tầng, sửa khóa hàng đợi, LEARNINGS.md). PR: không có.
Session con (cha: session_013thquJc9P5caD2hAwcsyRh, session main cũ):
- A session_013thquHLosX5wFiQZDDkuCN: sửa read-guard. XONG, push 3630e73 lên claude/swarm-a-read-guard (npm test 91/91). Không cần làm thêm trừ khi kiểm tra.
- B session_013thquEfbdhMshmL66tqqiQ: hiệu năng statusline. CHỜ người dùng duyệt commit/push lên claude/swarm-b-statusline-perf. Chưa được duyệt.
- C session_013thquGkHy336K2DmDtrfVd: thiết kế slot Windows (chỉ thiết kế). CHỜ duyệt commit/push lên claude/swarm-c-windows-slot.
- D session_013thquGkcKfG5rWn7EaE8LV: phân trang GET /events. CHỜ duyệt commit/push lên claude/swarm-d-events-paging.
- E (SolidWorks/SLP/theme/3D): CHƯA tạo. Cần người dùng cung cấp repo SLP, repo theme, cấu hình MCP SolidWorks, và session mẫu.
Decisions: Lead tự viết handoff và tự tạo session mới khi cần, không hỏi trước (LEARNINGS.md). Không commit/push lên nhánh gốc, không deploy. Session con đẩy lên nhánh outcome riêng, chỉ khi người dùng duyệt TRỰC TIẾP trong session đó (duyệt qua session khác không đủ).
Ruled out: Tự duyệt commit thay người dùng; gộp các session con vào một nhánh.
Next step: Hỏi người dùng về 18Ga, Cable Puller, report harness (tên hoặc ID session) và về repo SLP/theme. Theo dõi B, C, D: khi người dùng duyệt trực tiếp trong từng session, báo lại kết quả.
Verify: git log origin/claude/swarm-a-read-guard -1 (kỳ vọng 3630e73); npm test trên nhánh base (kỳ vọng 91 pass).
Constraints: prChecks = npm test. Trả lời tiếng Việt. Ghi rõ file:line khi kết luận. Không tiết lộ thông tin riêng tư.
