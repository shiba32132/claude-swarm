# claude-swarm — Bộ agent kiểu Agent Swarm cho Claude Code

Mỗi yêu cầu bạn gõ vào Claude Code đều đi qua **Lead**. Lead tự chọn agent phù hợp và giao việc
(coder, coder-lite, researcher, reviewer, tester, ux), kiểm tra lại kết quả rồi báo cho bạn. Bạn không cần gọi skill hay
nhắc tên agent. Lead và các vai khó chạy Claude Opus 5.5; code đơn giản chạy Sonnet 5.5 (xem "Model & phân vai").

Bên cạnh khung chat có pane **Swarm** với hai tab, tương tự dashboard agent-swarm:
- **Agents**: Lead, Coder 1–3 (Coder 1 = `coder`, Coder 2–3 = `coder-lite`), Researcher, Reviewer 1–2, Tester, UX. Mỗi dòng có trạng thái (IDLE/BUSY), công suất (đang chạy / tối đa), model, số task, chi phí, lần cập nhật cuối và việc đang làm.
- **Tasks**: lịch sử task gồm mô tả, trạng thái, chi phí, model, agent, người yêu cầu, thời gian chạy. Bấm vào một task để xem brief Lead gửi và kết quả.

## Cài đặt (cần Node.js ≥ 18; Windows, macOS, Linux)

```bash
git clone https://github.com/shiba32132/claude-swarm.git
```

```bash
cd claude-swarm && node install.js
```

Một lệnh này cài swarm cho mọi phiên Claude Code trên máy (thư mục `~/.claude`; trên Windows là `%USERPROFILE%\.claude`).
Trên macOS/Linux vẫn có thể chạy `./install.sh` (chỉ gọi lại `node install.js`).

Cập nhật bản mới: tự động (xem "Tự cập nhật"), hoặc chạy tay `git pull && node install.js` (chạy lại an toàn, không nhân đôi hook).

Chạy tự động không cần tương tác (ví dụ trong setup script của môi trường cloud): `node claude-swarm/install.js`.
Nếu có lệnh `claude` trong PATH, installer tự cài plugin pane; lỗi ở bước này chỉ là cảnh báo. Bỏ qua bước này: `SWARM_SKIP_PLUGIN=1`.
Nếu `/swarm-board` không có, chạy hai lệnh `/plugin` mà installer in ra trong Claude Code (đường dẫn `~/.claude/swarm/marketplace`).

Sau đó **mở lại Claude Code**. Pane Swarm tự mở cạnh khung chat; nếu đóng, gõ `/swarm-board` để mở lại.

Tuỳ chọn khác:
- Chỉ áp dụng cho một repo: `node install.js --project /path/to/repo`. Phần log và pane vẫn cài ở mức user.
- Không đặt Lead làm agent mặc định: `node install.js --no-default-lead`. Khi đó bạn chạy Lead bằng `claude --agent lead`.
- Không cài pane và log: `node install.js --no-board`.
- Mỗi lần bạn gửi prompt, mọi phiên (kể cả phiên cũ được resume, có từ trước khi cài swarm) đều được nhắc rằng nó là
  Lead và phải giao việc cho worker (đầy đủ ở prompt đầu tiên, sau đó một dòng). Tắt hẳn: `node install.js --no-lead-reminder`; tắt tạm: đặt biến môi trường
  `SWARM_LEAD_REMINDER=0`. `--no-default-lead` không tắt lời nhắc này.
- Bản web của dashboard ở http://localhost:7777, tự khởi động cùng phiên. Có thể chạy tay bằng `node ~/.claude/swarm/app/server.js`.
- Thanh trạng thái (tuỳ chọn): thêm vào `~/.claude/settings.json`:
  `"statusLine": {"type": "command", "command": "node ~/.claude/swarm/app/statusline.js"}`

## Cách Lead tự phân việc

| Yêu cầu | Lead giao cho |
|---|---|
| Hỏi về code, "X hoạt động thế nào", so sánh thư viện | `researcher` |
| Sửa lỗi chưa rõ nguyên nhân | `researcher` tìm nguyên nhân, `coder` sửa, `tester` kiểm chứng |
| Mọi thay đổi code (kể cả 1 dòng) | `coder-lite` nếu đơn giản, `coder` nếu khó; sau đó `reviewer`, rồi `tester` nếu hành vi thay đổi |
| Tính năng lớn | `researcher`, viết plan, tối đa 2 `coder-lite` (+ 1 `coder` cho phần khó) song song trên các file tách biệt, 2 `reviewer` song song (standards + spec), `ux` nếu có UI, cuối cùng `tester` |
| "Review PR/diff" | 2 `reviewer` song song (+ `ux` nếu có UI) |
| "Test thử / kiểm tra chạy được không" | `tester` |
| Câu hỏi nhanh không cần đọc repo | Lead tự trả lời |

Lead không tự sửa code. Lead tự kiểm tra lại kết quả của worker, không merge khi CI chưa xanh hoặc chưa có người
duyệt, và hỏi trước các thao tác không đảo ngược được.

## Model & phân vai

| Vai | Model | Dùng cho |
|---|---|---|
| Lead | Opus 5.5 | điều phối, định tuyến, kiểm tra kết quả |
| Coder 1 (`coder`) | Opus 5.5 | code khó: đồng thời, bảo mật, migration dữ liệu, thay đổi xuyên nhiều phần, chưa rõ nguyên nhân, hiệu năng; nhận việc leo thang từ Coder 2/3 |
| Coder 2, 3 (`coder-lite`) | Sonnet 5.5 | code đơn giản, spec rõ: một phân hệ, nguyên nhân đã biết, khoảng ≤ 100 dòng |
| Researcher, Reviewer, Tester, UX | Opus 5.5 cho việc khó; Sonnet cho việc đơn giản | nghiên cứu, review, kiểm chứng, UX |

Quy tắc leo thang: Lead đếm số lần Tester FAIL theo từng lỗi (cùng kịch bản/nguyên nhân). Nếu việc của Coder 2/3 bị
FAIL từ 3 lần trở lên cho cùng một lỗi, hoặc Coder 2/3 báo `blocked` vì việc quá khó, Lead chuyển việc sang Coder 1
kèm toàn bộ lịch sử (brief, diff, báo cáo của Tester). Coder 1 có thêm 2 vòng sửa, sau đó Lead hỏi bạn.

## Tiết kiệm token

Mỗi worker khởi động "lạnh" và phải đọc lại file, nên số lần gọi agent là chi phí chính. Lead tuân theo:

- **Model theo độ khó**: Researcher/Reviewer/Tester/UX chạy Sonnet (`model: "sonnet"`) cho việc đơn giản (review diff nhỏ,
  chạy bộ test có sẵn, tra cứu nhanh), Opus cho việc khó. Coder 1 vẫn là Opus, Coder 2/3 vẫn là Sonnet.
- **Ít lần gọi agent hơn**: thay đổi rất nhỏ (tài liệu, comment, giá trị config, sửa hiển nhiên ≤ ~10 dòng) chỉ cần
  `coder-lite`, Lead tự đọc diff, không review/test. Thay đổi nhỏ: một `reviewer` (cả hai trục), `tester` chỉ khi hành vi
  đổi mà coder chưa chạy test bao phủ. Hai `reviewer` chỉ cho diff lớn/rủi ro. Tra cứu file/symbol đơn thuần: Lead tự
  Grep/Read hoặc dùng agent `Explore`, không gọi `researcher`.
- **Dùng lại ngữ cảnh**: vòng sửa lỗi gửi lại cho đúng worker cũ bằng SendMessage; chỉ gọi worker mới khi leo thang
  `coder-lite` → `coder` hoặc worker cũ không còn.
- **Brief gọn**: trỏ tới file/dòng/tài liệu bằng đường dẫn thay vì dán nội dung; spec nguyên văn nhưng không kèm cả lịch sử.
- **Báo cáo ngắn**: worker kết thúc bằng báo cáo ≤ ~150 từ (trạng thái, file đã sửa, lệnh kiểm chứng + kết quả, vấn đề còn
  mở); không dán diff hay nội dung file trừ khi được hỏi.
- **Nhắc Lead gọn**: hook `lead-reminder.js` gửi đầy đủ quy tắc ở prompt đầu tiên của phiên (và sau khi phiên khởi động
  lại hoặc compact), các prompt sau chỉ một dòng nhắc. `CLAUDE.md` (nạp vào mọi phiên và mọi subagent) chỉ giữ phần tối
  thiểu; quy tắc đầy đủ nằm trong `agents/lead.md`.

## Hàng đợi

Số agent chạy cùng lúc của mỗi vai trò bị giới hạn trên toàn máy, tính chung mọi phiên Claude Code: Coder 1 (`coder`) = 1,
Coder 2+3 (`coder-lite`) = 2, `reviewer` 4 (2 vị trí × 2), `researcher` 1, `tester` 1, `ux` 1. Lead không bị hàng đợi giới hạn (Lead chính là phiên đang chạy). Khi mọi agent của vai trò đó đều bận, task
mới phải xếp hàng (theo thứ tự đến trước) cho tới khi có chỗ trống. Trong lúc chờ, lượt của Lead cũng dừng lại, còn
dashboard và pane hiện task ở trạng thái `queued`. Các loại agent có sẵn ngoài roster (Explore, general-purpose, …)
không bao giờ phải xếp hàng. Công suất lấy từ roster (`slots` × `capacity`).

- `SWARM_QUEUE_MAX_WAIT_S` (mặc định 1800): chờ quá thời gian này thì task bị từ chối, kèm lý do. Hook PreToolUse
  có timeout 1900 giây nên giá trị bị chặn ở tối đa 1850 giây.
- `SWARM_QUEUE_POLL_MS` (mặc định 2000): bao lâu kiểm tra lại một lần.

## Tự cập nhật

Installer ghi lại thư mục repo đã chạy nó (`~/.claude/swarm/source.json`, kèm các tuỳ chọn đã dùng). Khi mở một session,
swarm tự kéo bản mới (`git pull --ff-only`) tối đa mỗi 6 giờ, chạy ngầm, không làm chậm session; nếu có bản mới thì chạy
lại `install.js` với đúng các tuỳ chọn cũ. Bản mới có hiệu lực từ các session mở **sau** lần cập nhật (hook và agent được
nạp lúc session bắt đầu).
- Tắt: đặt biến môi trường `SWARM_AUTO_UPDATE=0`.
- Log: `~/.claude/swarm/update.log` (mỗi lần thử một dòng; lỗi chỉ được ghi log, không bao giờ làm hỏng session).
- Không áp dụng cho cài đặt `--project` và khi cài với `--no-board`. Nếu repo có thay đổi cục bộ làm `git pull --ff-only` thất bại, lỗi được ghi vào log.

## Phiên cloud

Mỗi phiên cloud (claude.ai/code trên web hoặc iPhone) chạy trong container mới. Để mọi phiên cloud đều có swarm, thêm
một lần vào Setup script của môi trường cloud (menu môi trường → Edit → Setup script):

```bash
if [ ! -d /tmp/claude-swarm ]; then git clone -q --depth 1 https://github.com/shiba32132/claude-swarm.git /tmp/claude-swarm || true; fi
if [ -f /tmp/claude-swarm/install.js ]; then SWARM_SKIP_PLUGIN=1 node /tmp/claude-swarm/install.js || true; fi
```

Script không bao giờ làm hỏng phiên: nếu không tải được repo, phiên vẫn chạy, chỉ là không có swarm.

## Giới hạn

- Phiên cloud (web/iPhone) chỉ có swarm khi môi trường cloud có setup script chạy `install.js` (xem "Phiên cloud"). Pane Swarm không hiện trên web; dùng log và hàng đợi như bình thường.
- Hàng đợi chỉ có tác dụng trên từng máy, không chia sẻ giữa các máy.
- Windows: `node install.js` không cần bash, nhưng chưa được thử trên máy Windows thật.
- `--no-default-lead` không tắt lời nhắc Lead: lời nhắc vẫn chạy trừ khi dùng `--no-lead-reminder`. Lời nhắc không áp dụng cho
  phiên khởi động bằng `--agent` khác `lead`.

## Cấu trúc

```
agents/        lead.md (phiên chính) + coder, coder-lite, researcher, reviewer, tester, ux
skills/        engineering-standards (chuẩn code), handoff, remember
CLAUDE.md      quy ước chung: thư mục thoughts/shared/, mục "## Repo guidelines"
dashboard/     hook.js (ghi log hoạt động), update.js (tự cập nhật), lib.js, server.js + index.html (web), statusline.js
plugins/swarm-board/   mod pane cạnh khung chat (đọc ~/.claude/swarm/events.jsonl)
.claude-plugin/marketplace.json   marketplace cục bộ để cài pane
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
