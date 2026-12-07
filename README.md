# claude-swarm — Bộ agent kiểu Agent Swarm cho Claude Code

Mỗi yêu cầu bạn gõ vào Claude Code đều đi qua **Lead**. Lead tự chọn agent phù hợp và giao việc
(coder, researcher, reviewer, tester, ux), kiểm tra lại kết quả rồi báo cho bạn. Bạn không cần gọi skill hay
nhắc tên agent. Toàn bộ chạy bằng engine Anthropic (Claude Opus 5.5).

Bên cạnh khung chat có pane **Swarm** với hai tab, tương tự dashboard agent-swarm:
- **Agents**: Lead, Coder 1–3, Researcher, Reviewer 1–2, Tester, UX. Mỗi dòng có trạng thái (IDLE/BUSY), công suất (đang chạy / tối đa), model, số task, chi phí, lần cập nhật cuối và việc đang làm.
- **Tasks**: lịch sử task gồm mô tả, trạng thái, chi phí, model, agent, người yêu cầu, thời gian chạy. Bấm vào một task để xem brief Lead gửi và kết quả.

## Cài đặt (cần Node.js)

```bash
git clone https://github.com/shiba32132/claude-swarm.git
```

```bash
cd claude-swarm && ./install.sh
```

Cập nhật bản mới: `git pull && ./install.sh` (chạy lại an toàn, không nhân đôi hook).

Sau đó **mở lại Claude Code**. Pane Swarm tự mở cạnh khung chat; nếu đóng, gõ `/swarm-board` để mở lại.

Tuỳ chọn khác:
- Chỉ áp dụng cho một repo: `./install.sh --project /path/to/repo`. Phần log và pane vẫn cài ở mức user.
- Không đặt Lead làm agent mặc định: `./install.sh --no-default-lead`. Khi đó bạn chạy Lead bằng `claude --agent lead`.
- Không cài pane và log: `./install.sh --no-board`.
- Bản web của dashboard ở http://localhost:7777, tự khởi động cùng phiên. Có thể chạy tay bằng `node ~/.claude/swarm/app/server.js`.
- Thanh trạng thái (tuỳ chọn): thêm vào `~/.claude/settings.json`:
  `"statusLine": {"type": "command", "command": "node ~/.claude/swarm/app/statusline.js"}`

## Cách Lead tự phân việc

| Yêu cầu | Lead giao cho |
|---|---|
| Hỏi về code, "X hoạt động thế nào", so sánh thư viện | `researcher` |
| Sửa lỗi chưa rõ nguyên nhân | `researcher` tìm nguyên nhân, `coder` sửa, `tester` kiểm chứng |
| Mọi thay đổi code (kể cả 1 dòng) | `coder`, sau đó `reviewer`, rồi `tester` nếu hành vi thay đổi |
| Tính năng lớn | `researcher`, viết plan, tối đa 3 `coder` song song trên các file tách biệt, 2 `reviewer` song song (standards + spec), `ux` nếu có UI, cuối cùng `tester` |
| "Review PR/diff" | 2 `reviewer` song song (+ `ux` nếu có UI) |
| "Test thử / kiểm tra chạy được không" | `tester` |
| Câu hỏi nhanh không cần đọc repo | Lead tự trả lời |

Lead không tự sửa code. Lead tự kiểm tra lại kết quả của worker, không merge khi CI chưa xanh hoặc chưa có người
duyệt, và hỏi trước các thao tác không đảo ngược được.

## Cấu trúc

```
agents/        lead.md (phiên chính) + coder, researcher, reviewer, tester, ux
skills/        engineering-standards (chuẩn code), handoff, remember
CLAUDE.md      quy ước chung: thư mục thoughts/shared/, mục "## Repo guidelines"
dashboard/     hook.js (ghi log hoạt động), lib.js, server.js + index.html (web), statusline.js
plugins/swarm-board/   mod pane cạnh khung chat (đọc ~/.claude/swarm/events.jsonl)
.claude-plugin/marketplace.json   marketplace cục bộ để cài pane
originals/     template gốc của agent-swarm (SOUL/IDENTITY/CLAUDE/TOOLS/HEARTBEAT) để tham khảo
```

Nên thêm vào CLAUDE.md của mỗi repo:

```markdown
## Repo guidelines
- prChecks: `npm run lint && npm test`
- mergeChecks: CI green; 1 human approval
- allowMerge: false
- review: tests required for code changes
```

## Chi phí

Chi phí được tính từ transcript của từng agent theo giá Opus 5.5: $4 input, $20 output, $0.2 đọc cache,
$5 ghi cache 5 phút, $8 ghi cache 1 giờ (tính trên 1M token). Khi thử, tổng chi phí của Lead, Coder và Reviewer khớp
đúng số Claude Code báo. Với model khác (Sonnet, Haiku), thêm giá vào `~/.claude/swarm/pricing.json`; khi chưa có giá,
cột chi phí hiện `—`. Muốn đổi tên hoặc công suất các vị trí agent, sửa `ROSTER` trong `dashboard/lib.js` và trong `plugins/swarm-board/hooks/register.tsx`.
