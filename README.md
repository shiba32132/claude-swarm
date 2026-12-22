# claude-swarm — Bộ agent kiểu Agent Swarm cho Claude Code

Mỗi yêu cầu bạn gõ vào Claude Code đều đi qua **Lead**. Việc nhỏ (hỏi đáp, tra cứu, sửa code nhỏ) Lead tự làm như một
phiên Claude Code bình thường; việc lớn, tách song song được hoặc rủi ro thì Lead giao cho agent phù hợp (coder, coder-lite,
researcher, reviewer, tester, ux), kiểm tra lại kết quả rồi báo cho bạn. Bạn không cần gọi skill hay nhắc tên agent. Lead và các vai khó chạy Claude Opus 5.6; code đơn giản chạy Sonnet 5.6 (xem "Model & phân vai").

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
- Lead luôn chạy Opus: cài đặt ghi `"model": "opus"` vào settings (file agent không ép được model của session). App desktop vẫn chạy model chọn ở khung chat (đã thấy Sonnet 5.5 dù settings ghi opus), nên chọn Opus ở đó.
- Model 5.6: cài đặt ghi `ANTHROPIC_DEFAULT_OPUS_MODEL=claude-opus-5-6` và `ANTHROPIC_DEFAULT_SONNET_MODEL=claude-sonnet-5-6` vào `env` của settings, nên mọi chỗ dùng `opus`/`sonnet` (Lead, file agent, `model` khi giao việc) chạy bản 5.6 (alias sẵn của Claude Code có thể chậm một bản).
- Không đặt Lead làm agent mặc định: `node install.js --no-default-lead`. Khi đó bạn chạy Lead bằng `claude --agent lead`.
- Không cài pane và log: `node install.js --no-board`.
- Mỗi lần bạn gửi prompt, mọi phiên (kể cả phiên cũ được resume, có từ trước khi cài swarm) đều được nhắc rằng nó là
  Lead và theo quy tắc tự làm việc nhỏ, giao việc lớn cho worker (đầy đủ ở prompt đầu tiên, sau đó một dòng). Tắt hẳn: `node install.js --no-lead-reminder`; tắt tạm: đặt biến môi trường
  `SWARM_LEAD_REMINDER=0`. `--no-default-lead` không tắt lời nhắc này.
- Bản web của dashboard ở http://localhost:7777, tự khởi động cùng phiên. Có thể chạy tay bằng `node ~/.claude/swarm/app/server.js`.
- Thanh trạng thái (tuỳ chọn): thêm vào `~/.claude/settings.json`:
  `"statusLine": {"type": "command", "command": "node ~/.claude/swarm/app/statusline.js"}`. Trên Windows thay `node` bằng
  đường dẫn đầy đủ, ví dụ `C:/Users/<tên>/AppData/Local/nodejs/node.exe C:/Users/<tên>/.claude/swarm/app/statusline.js` (không ngoặc kép).

## Cách Lead tự phân việc

| Yêu cầu | Lead giao cho |
|---|---|
| Câu hỏi, giải thích, tra cứu file/symbol | Lead tự làm |
| Sửa code nhỏ (1–2 file, rõ cần sửa gì, ≲ 50 dòng, không đụng vùng rủi ro) | Lead tự sửa và tự chạy test liên quan nếu nhanh |
| Thay đổi lớn (nhiều file/phân hệ hoặc > ~50 dòng) | `coder-lite` nếu spec rõ, `coder` nếu khó/rủi ro (đồng thời, bảo mật, migration dữ liệu, chưa rõ nguyên nhân) |
| Việc tách được thành nhiều phần độc lập | nhiều worker chạy song song trên các file tách biệt |
| Lỗi chưa rõ nguyên nhân, nghiên cứu sâu codebase/web | `researcher` tìm nguyên nhân; sửa nhỏ thì Lead tự sửa |
| "Review PR/diff", hoặc diff lớn/rủi ro | `reviewer` (2 song song nếu lớn: standards + spec; + `ux` nếu có UI) |
| Kiểm chứng end-to-end mà Lead không tự kiểm tra nhanh được | `tester` |

Lead tự làm việc nhỏ, chỉ giao việc khi đáng (mỗi worker khởi động "lạnh", tốn ngữ cảnh). Lead tự kiểm tra lại kết quả của worker, không merge khi CI chưa xanh hoặc chưa có người
duyệt, và hỏi trước các thao tác không đảo ngược được.

## Model & phân vai

| Vai | Model | Dùng cho |
|---|---|---|
| Lead | Opus 5.6 | tự làm việc nhỏ; điều phối, định tuyến, kiểm tra kết quả |
| Coder 1 (`coder`) | Opus 5.6 | code khó: đồng thời, bảo mật, migration dữ liệu, thay đổi xuyên nhiều phần, chưa rõ nguyên nhân, hiệu năng; nhận việc leo thang từ Coder 2/3 |
| Coder 2, 3 (`coder-lite`) | Sonnet 5.6 | code đơn giản, spec rõ: một phân hệ, nguyên nhân đã biết, khoảng ≤ 100 dòng |
| Researcher, Reviewer, Tester, UX | Opus 5.6 cho việc khó; Sonnet 5.6 cho việc đơn giản | nghiên cứu, review, kiểm chứng, UX |

Quy tắc leo thang: Lead đếm số lần Tester FAIL theo từng lỗi (cùng kịch bản/nguyên nhân). Nếu việc của Coder 2/3 bị
FAIL từ 3 lần trở lên cho cùng một lỗi, hoặc Coder 2/3 báo `blocked` vì việc quá khó, Lead chuyển việc sang Coder 1
kèm toàn bộ lịch sử (brief, diff, báo cáo của Tester). Coder 1 có thêm 2 vòng sửa, sau đó Lead hỏi bạn.

## Tiết kiệm token

Mỗi worker khởi động "lạnh" và phải đọc lại file, nên số lần gọi agent là chi phí chính. Lead tuân theo:

- **Tự làm việc nhỏ**: hỏi đáp, giải thích, tra cứu (Grep/Read hoặc agent `Explore`) và sửa code nhỏ (1–2 file, ≲ 50 dòng,
  không rủi ro) Lead tự làm, không gọi subagent. Chỉ giao việc lớn, tách song song được, rủi ro, hoặc cần review/kiểm chứng độc lập.

- **Model theo độ khó**: Researcher/Reviewer/Tester/UX chạy Sonnet (`model: "sonnet"`) cho việc đơn giản (review diff nhỏ,
  chạy bộ test có sẵn, tra cứu nhanh), Opus cho việc khó. Coder 1 vẫn là Opus, Coder 2/3 vẫn là Sonnet.
- **Gợi ý handoff khi session dài**: hook nhắc Lead viết handoff (skill `handoff`) rồi tiếp tục ở session mới khi ngữ cảnh của câu trả lời gần nhất ≥ `SWARM_HANDOFF_TOKENS` (mặc định 75% cửa sổ ngữ cảnh: 300k với cửa sổ 400k, 750k với 1M; cửa sổ lấy từ `SWARM_CONTEXT_WINDOW`, nếu không có thì 1M khi model có `[1m]`, còn lại 400k; số token đọc từ `usage` trong transcript; chỉ khi không thấy `usage` mới dùng kích thước transcript ≥ `SWARM_HANDOFF_KB`, mặc định 600 KB, vì transcript trên cloud phình theo danh sách công cụ của connector) hoặc ≥ `SWARM_HANDOFF_PROMPTS` (mặc định 40) prompt; tối đa 1 lần/15 prompt, tắt bằng `SWARM_HANDOFF=0`. Ở mọi môi trường, Lead tự handoff và mở phiên mới ở điểm dừng an toàn (không worker đang chạy, không câu hỏi chờ, không có việc chưa push nếu chưa được phép). Cloud (`CLAUDE_CODE_REMOTE=true`): `create_session`; phiên cũ dừng và chuyển tiếp tin, phiên mới archive phiên cũ khi nhận prompt thật đầu tiên của người dùng; phiên sub tự báo về Lead mới. Local: mở terminal mới chạy `claude "Đọc <path> và làm tiếp"` cùng thư mục; không mở được thì đưa người dùng câu lệnh để dán. Phiên cũ ghi tiến trình `claude` của mình (`~/.claude/swarm/app/old-session.js record`: pid + thời điểm khởi động) vào file handoff; phiên mới, khi nhận prompt thật đầu tiên, đóng đúng tiến trình đó (`close <pid> <start>`, chỉ khi pid, thời điểm khởi động và dòng lệnh có `claude` còn khớp, nên không đóng nhầm tiến trình khác dùng lại pid). Hội thoại cũ vẫn mở lại được bằng `claude --resume`.
- **Ít lần gọi agent hơn**: `reviewer` chỉ khi bạn yêu cầu hoặc diff lớn/rủi ro (hai `reviewer` cho diff lớn), `tester`
  chỉ khi cần kiểm chứng end-to-end mà Lead không tự kiểm tra nhanh được.
- **Dùng lại ngữ cảnh**: vòng sửa lỗi gửi lại cho đúng worker cũ bằng SendMessage; chỉ gọi worker mới khi leo thang
  `coder-lite` → `coder` hoặc worker cũ không còn.
- **Brief gọn**: trỏ tới file/dòng/tài liệu bằng đường dẫn thay vì dán nội dung; spec nguyên văn nhưng không kèm cả lịch sử.
- **Báo cáo ngắn**: worker kết thúc bằng báo cáo ≤ ~150 từ (trạng thái, file đã sửa, lệnh kiểm chứng + kết quả, vấn đề còn
  mở); không dán diff hay nội dung file trừ khi được hỏi.
- **Nhắc Lead gọn**: hook `lead-reminder.js` gửi đầy đủ quy tắc ở prompt đầu tiên của phiên (và sau khi phiên khởi động
  lại hoặc compact), các prompt sau chỉ một dòng nhắc. `CLAUDE.md` (nạp vào mọi phiên và mọi subagent) chỉ giữ phần tối
  thiểu; quy tắc đầy đủ nằm trong `agents/lead.md`.
- **Bàn giao khi sửa lỗi kéo dài**: sau 3 vòng sửa với cùng một worker, Lead yêu cầu worker ghi bản bàn giao ngắn vào
  `thoughts/shared/plans/<ngày>-<chủ đề>-handoff.md` (mục tiêu, đã đổi gì, đã thử gì và vì sao thất bại, output lỗi cuối,
  bước tiếp theo), rồi tiếp tục với worker MỚI chỉ nhận đường dẫn file đó. Tìm kiếm rộng giao cho agent `Explore` chỉ để
  định vị (file/dòng); worker tự đọc phần code đã định vị trước khi sửa.
- **Vệ sinh ngữ cảnh**: mọi worker Grep/Glob trước rồi chỉ Read đúng đoạn cần (offset/limit); không đọc file sinh ra, minify,
  lock, nhị phân hay xuất dữ liệu (CAD/STEP/STL, JSON/CSV lớn, HTML/bundle đã build) nếu việc không nói về chúng; output
  lệnh dài thì lọc lỗi hoặc ghi ra file rồi đọc phần liên quan.
- **Read guard**: hook `dashboard/read-guard.js` (PreToolUse, matcher `Read`) từ chối Read cả file lớn hơn
  `SWARM_READ_MAX_KB` KB (mặc định 64) khi không có `offset`/`limit`, kèm gợi ý dùng Grep rồi Read theo đoạn (PDF: dùng
  `pages`). Ảnh (png/jpg/gif/webp/bmp), PDF có `pages` và Read có `allow_large` luôn được cho qua. Tắt bằng
  `SWARM_READ_GUARD=0`, hoặc không cài bằng `node install.js --no-read-guard`. Lỗi bất kỳ thì cho qua.

## Hàng đợi

Số agent chạy cùng lúc của mỗi vai trò bị giới hạn trên toàn máy, tính chung mọi phiên Claude Code: Coder 1 (`coder`) = 1,
Coder 2+3 (`coder-lite`) = 2, `reviewer` 4 (2 vị trí × 2), `researcher` 1, `tester` 1, `ux` 1. Lead không bị hàng đợi giới hạn (Lead chính là phiên đang chạy). Khi mọi agent của vai trò đó đều bận, task
mới phải xếp hàng (theo thứ tự đến trước) cho tới khi có chỗ trống. Trong lúc chờ, lượt của Lead cũng dừng lại, còn
dashboard và pane hiện task ở trạng thái `queued`. Các loại agent có sẵn ngoài roster (Explore, general-purpose, …)
không bao giờ phải xếp hàng. Công suất lấy từ roster (`slots` × `capacity`).

- `SWARM_QUEUE_MAX_WAIT_S` (mặc định 1800): chờ quá thời gian này thì task bị từ chối, kèm lý do. Hook PreToolUse
  có timeout 1900 giây nên giá trị bị chặn ở tối đa 1850 giây.
- `SWARM_QUEUE_POLL_MS` (mặc định 2000): bao lâu kiểm tra lại một lần.
- `SWARM_STUCK_S` (mặc định 2700): agent đang chạy có transcript im lặng quá thời gian này bị đánh dấu `stuck` trên
  dashboard và pane. Chỉ để hiển thị: agent vẫn giữ chỗ; dừng nó bằng `TaskStop <agentId>` thì chỗ mới được trả
  (`SubagentStop` không chạy khi agent bị dừng, nên hook `PostToolUse` của `TaskStop` và thông báo
  `killed` gửi về phiên ghi `agent_stop` thay).
- Chỗ được cấp giữ tối đa 60 giây chờ agent khởi động. Nếu lời gọi Agent bị bước kiểm tra quyền từ chối sau khi đã được
  cấp chỗ, hook `PermissionDenied` ghi `denied` và trả chỗ ngay, task đó không hiện trên bảng.
- Phiên được resume (`--resume`/`--continue`) là tiến trình mới: agent của tiến trình cũ được tính là đã dừng, không giữ chỗ.
  Agent được gọi tiếp bằng SendMessage vẫn là task cũ (chi phí cộng dồn), không lấy chỗ của một lời gọi khác.

### Hàng đợi chung cho mọi máy (Cloudflare)

Mặc định hàng đợi chỉ tính trên từng máy (mỗi phiên cloud là một container riêng). Để laptop và mọi phiên cloud dùng
chung một hàng đợi, chạy `queue-server/` (một Cloudflare Worker + một Durable Object, gói miễn phí là đủ):

```bash
cd queue-server
npx wrangler deploy                          # in ra URL https://swarm-queue.<tên>.workers.dev
npx wrangler secret put SWARM_QUEUE_TOKEN    # dán một token ngẫu nhiên dài (vd. openssl rand -hex 32)
```

Trên mỗi máy: `SWARM_QUEUE_TOKEN=<token> node install.js --queue-url https://swarm-queue.<tên>.workers.dev` (nên dùng
biến môi trường; `--queue-token <token>` cũng được nhưng token sẽ nằm trong lịch sử shell). Installer ghi
vào `~/.claude/swarm/remote.json` (quyền 0600; token không vào `source.json`, lần tự cập nhật sau vẫn giữ). Phiên cloud:
chỉ ghi url (`--queue-url` không kèm token), còn token đặt làm network secret của môi trường cho host đó
(`Authorization: Bearer`). Cũng có thể dùng biến môi trường `SWARM_QUEUE_URL` / `SWARM_QUEUE_TOKEN`.

- Hook gửi mọi sự kiện lên server và xin chỗ ở đó, nên một vai trò bận ở máy này thì máy kia cũng phải chờ.
  `events.jsonl` cục bộ vẫn được ghi như cũ (pane, dashboard).
- Server lỗi hoặc trả lời chậm quá 2 giây (`SWARM_REMOTE_TIMEOUT_MS`, tối đa 3 giây): phần còn lại của lần gọi đó dùng
  hàng đợi cục bộ (vẫn tính thời gian đã chờ), ghi `remote_error` vào log cục bộ, không bao giờ treo phiên. Sự kiện chưa
  gửi được nằm ở `remote-spool.jsonl`, được gửi lại từng phần ở các lần sau.
- `SWARM_REMOTE_POLL_MS` (mặc định 5000, tối đa 10000): khoảng cách giữa các lần hỏi lại khi đang chờ. Task đang chờ mà
  không hỏi lại quá 30 giây (máy tắt, mất mạng; biến `SWARM_WAITER_TTL_MS` của Worker) thì mất chỗ trong hàng.
- Mỗi máy có id riêng (`~/.claude/swarm/host-id`) và tự báo các tiến trình đã chết của chính nó. Agent của máy khác mà
  không có tin tức gì sẽ hết giữ chỗ sau 2 giờ (biến `SWARM_REMOTE_STALE_MS` của Worker).
- Một bảng cho mọi máy: `sync.js` (hook tự bật, mỗi máy một tiến trình) cứ 10 giây (`SWARM_SYNC_MS`, tối thiểu 5000)
  lấy sự kiện của các máy khác (`GET /events`, theo thứ tự server nhận nên sự kiện gửi trễ từ máy offline không bị sót; bỏ sự kiện của chính máy này) vào `~/.claude/swarm/remote-events.jsonl`.
  Pane, status line và web dashboard gộp file đó với log cục bộ, nên mọi phiên thấy cùng số agent bận/đang chờ và cùng
  danh sách task. Khi không có gì mới (server không có sự kiện mới, log máy này không đổi) sync giãn nhịp gấp đôi mỗi
  lần, tối đa 60 giây; có hoạt động là quay lại 10 giây. Tiến trình của máy khác chỉ kết thúc khi máy đó báo (`proc_gone`), không kiểm tra pid ở máy này. Bản
  sao cũ hơn 90 giây (server không trả lời, sync đã dừng) bị bỏ qua: bảng chỉ hiện máy này. Sync tự dừng khi server
  không trả lời 5 phút hoặc máy này không có hoạt động 2 giờ; lần gọi hook sau bật lại. `SWARM_SYNC=0`: không bật.
- Tắt: xoá `~/.claude/swarm/remote.json`. Lộ token: chạy lại `wrangler secret put SWARM_QUEUE_TOKEN` và cài lại các máy.

## Tự cập nhật

Installer ghi lại thư mục repo đã chạy nó (`~/.claude/swarm/source.json`, kèm các tuỳ chọn đã dùng). Khi mở một session,
swarm tự kéo bản mới (`git pull --ff-only`) tối đa mỗi 15 phút, chạy ngầm, không làm chậm session; nếu có bản mới thì chạy
lại `install.js` với đúng các tuỳ chọn cũ. Bản mới có hiệu lực từ các session mở **sau** lần cập nhật (hook và agent được
nạp lúc session bắt đầu).
- Tắt: đặt biến môi trường `SWARM_AUTO_UPDATE=0`.
- Log: `~/.claude/swarm/update.log` (mỗi lần thử một dòng; lỗi chỉ được ghi log, không bao giờ làm hỏng session).
- Không áp dụng cho cài đặt `--project` và khi cài với `--no-board`. Nếu repo có thay đổi cục bộ làm `git pull --ff-only` thất bại, lỗi được ghi vào log.

## Phiên cloud

Mỗi phiên cloud (claude.ai/code trên web hoặc iPhone) chạy trong container mới. Để mọi phiên cloud đều có swarm, thêm
một lần vào Setup script của môi trường cloud (menu môi trường → Edit → Setup script):

```bash
if [ ! -d /tmp/claude-swarm ]; then git clone -q --depth 1 https://github.com/shiba32132/claude-swarm.git /tmp/claude-swarm || true
else git -C /tmp/claude-swarm pull -q --ff-only || true; fi
if [ -f /tmp/claude-swarm/install.js ]; then SWARM_SKIP_PLUGIN=1 node /tmp/claude-swarm/install.js || true; fi
```

Container được dùng lại thì kéo bản mới (`git pull --ff-only`). Script không bao giờ làm hỏng phiên: nếu không tải được repo, phiên vẫn chạy, chỉ là không có swarm.

Bảng swarm (plugin swarm-board, kèm theme cho-saigon: nền chợ, mỗi agent một sạp) ở mọi phiên cloud, có hay không gắn repo
này: thêm vào cuối cùng Setup script đó

```bash
if command -v claude >/dev/null 2>&1; then
  claude plugin marketplace add shiba32132/claude-swarm >/dev/null 2>&1 || true
  claude plugin install swarm-board@claude-swarm --scope user >/dev/null 2>&1 || true
fi
```

Dự phòng: phiên cloud có gắn repo này còn được hook SessionStart trong `.claude/settings.json` cài swarm-board nếu chưa có
(chỉ chạy khi `CLAUDE_CODE_REMOTE=true`). Hook của repo không chạy ở phiên không gắn repo, nên Setup script mới là đường chính.

## Kiểm tra mạng công ty

`node netcheck.js` (không cần admin, không cần cài gì) thử từng host swarm cần: DNS → TLS → mã HTTP, và ai cấp chứng chỉ
TLS (proxy công ty soi HTTPS sẽ hiện tên lạ ở cột `issuer`). Thêm host khác: `node netcheck.js my.host.com:8443`.
Dùng `HTTPS_PROXY` nếu có. Trên Windows: `%LOCALAPPDATA%\nodejs\node.exe netcheck.js`.

## Giới hạn

- Phiên cloud (web/iPhone) chỉ có swarm khi môi trường cloud có setup script chạy `install.js` (xem "Phiên cloud"). Pane Swarm không hiện trên web; dùng log và hàng đợi như bình thường.
- Hàng đợi chỉ có tác dụng trên từng máy, trừ khi dùng hàng đợi chung (xem "Hàng đợi chung cho mọi máy").
- Windows: `node install.js` không cần bash và đã chạy trên Windows thật (không quyền admin, Node ở `%LOCALAPPDATA%\nodejs`). Hook
  được ghi bằng đường dẫn đầy đủ tới `node.exe`, không bọc cả đường dẫn trong ngoặc kép, chỉ đặt ngoặc kép quanh khoảng trắng
  (`C:/Program" "Files/nodejs/node.exe`), vì `cmd /c` bỏ mất ngoặc kép đầu và cuối của dòng bắt đầu bằng ngoặc kép.
  App desktop cài pane từ bản sao `~/.claude/swarm/marketplace`; bản đó chỉ đổi khi `install.js` chạy lại (tay hoặc tự cập nhật).
- Hàng đợi chưa giữ chỗ khi agent đã trả lời xong nhưng task chạy nền (`run_in_background`) của nó vẫn chạy: SubagentStop
  không cho biết task nền thuộc agent nào.
- Từ chối trong hộp thoại xin quyền của chính bạn có thể không kích hoạt `PermissionDenied`; khi đó chỗ được trả sau 60 giây.
- Bảng chung (`sync.js`): mỗi máy gửi tối đa khoảng 8.600 request/ngày khi bận liên tục (10 giây một lần), khoảng 1.500
  khi rảnh (60 giây một lần), cộng các lần hỏi lại `/admit` khi đang chờ. Gói miễn phí của Durable Objects cho 100.000
  request/ngày; nhiều máy cùng bận hơn thì tăng `SWARM_SYNC_MS`. Bảng của máy khác trễ tối đa một chu kỳ sync; trên web dashboard dòng Lead hiện
  model `—` (model của Lead chỉ hiện trong pane, theo đúng phiên đang xem).
- `--no-default-lead` không tắt lời nhắc Lead: lời nhắc vẫn chạy trừ khi dùng `--no-lead-reminder`. Lời nhắc không áp dụng cho
  phiên khởi động bằng `--agent` khác `lead`.

## Cấu trúc

```
agents/        lead.md (phiên chính) + coder, coder-lite, researcher, reviewer, tester, ux
skills/        engineering-standards (chuẩn code), handoff, remember
swarm-conventions.md  quy ước chung: thư mục thoughts/shared/, mục "## Repo guidelines"
dashboard/     hook.js (ghi log hoạt động), update.js (tự cập nhật), lib.js, queue-core.js (logic hàng đợi), server.js + index.html (web), statusline.js, sync.js (sự kiện của các máy khác cho bảng)
queue-server/  Cloudflare Worker + Durable Object: hàng đợi chung cho mọi máy
plugins/swarm-board/   mod pane cạnh khung chat (đọc ~/.claude/swarm/events.jsonl và remote-events.jsonl)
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

Chi phí được tính từ transcript của từng agent theo giá niêm yết (tính trên 1M token): Opus 5.6/5.5 $4 input, $20 output,
$0.2 đọc cache, $5 ghi cache 5 phút, $8 ghi cache 1 giờ; Sonnet 5.6/5.5 $2, $10, $0.1, $2.5, $4. Khi thử, tổng chi phí của Lead, Coder và Reviewer khớp
đúng số Claude Code báo. Với model khác (ví dụ Haiku), thêm giá vào `~/.claude/swarm/pricing.json`; khi chưa có giá,
cột chi phí hiện `—`. Muốn đổi tên hoặc công suất các vị trí agent, sửa `ROSTER` trong `dashboard/lib.js` và trong `plugins/swarm-board/hooks/register.tsx`.
