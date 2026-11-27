# Quiz lớp học

Ứng dụng quản lý quiz cho Admin, giáo viên và học sinh. Lộ trình chức năng nằm trong [process.md](process.md), yêu cầu tổng thể nằm trong [plan.md](plan.md).

## Stack

- `quiz-fe`: Next.js App Router, React, Tailwind CSS và cấu hình shadcn/ui.
- `quiz-be`: Fastify, Drizzle ORM và PostgreSQL (`pg`).
- pnpm workspace dùng TypeScript.

## Phát triển cục bộ

Yêu cầu Node.js 22 trở lên, pnpm 10 và Docker Compose.

```powershell
Copy-Item .env.example .env
pnpm install
pnpm dev
```

`pnpm dev` tự khởi động PostgreSQL bằng Docker Compose, áp dụng migration, tạo tài khoản admin nếu chưa có, rồi chạy web và API cùng lúc. Web chạy tại `http://localhost:3000`; Fastify chạy tại `http://127.0.0.1:4100`; PostgreSQL được bind vào `localhost:5433` mặc định (`POSTGRES_PORT` có thể đổi nếu cổng này đang bận). Tài khoản khởi tạo là `admin` / `Admin@1234`. Hãy thay `ADMIN_INITIAL_PASSWORD` trong `.env` trước khi tạo tài khoản nếu dùng dữ liệu thật. Lệnh khởi tạo chỉ tạo tài khoản một lần và lưu mật khẩu bằng scrypt.

API local ưu tiên `quiz-be/.env.local` cho cấu hình riêng, rồi đọc `.env` ở thư mục gốc để bổ sung biến còn thiếu. Đặt `DATABASE_URL` trong file local trỏ tới `localhost:${POSTGRES_PORT}` của PostgreSQL Docker; frontend local dùng `http://127.0.0.1:4100` qua `/api`. File `.env.local` được Git bỏ qua.

Để phát triển chỉ một dịch vụ, dùng `pnpm --filter @quiz/web dev` hoặc `pnpm --filter @quiz/api dev`. Web vẫn cần API ở `127.0.0.1:4100`; nếu chỉ chạy web, hãy giữ API chạy trong terminal khác. Lệnh `pnpm dev:prepare` chạy riêng bước chuẩn bị database khi cần.

## Đăng ký giáo viên

Giáo viên có thể tự đăng ký tại `/register` với tên đăng nhập, email và mật khẩu. Tài khoản mới ở trạng thái chờ duyệt; admin mở trang **Giáo viên** để duyệt hoặc từ chối. Email bắt buộc và không được trùng, nhưng hiện chưa có bước xác minh email.

## Quản lý quiz

Giáo viên chỉ quản lý quiz do mình tạo; admin có thể quản lý tất cả. Quiz đã ngừng có thể được mở lại bằng cách đặt hạn link mới trong tương lai. Thao tác xóa ẩn quiz và chặn lượt làm mới, đồng thời giữ kết quả đã nộp.

## Nhập quiz từ Excel

Trong trang **Bài quiz của tôi**, chọn **Tải file mẫu** cạnh nút **Nhập Excel**, đọc sheet `Hướng dẫn`, điền hai sheet `Quiz` và `Questions`, rồi chọn **Nhập Excel** để tải file `.xlsx` lên. Ví dụ chỉ nằm trong sheet hướng dẫn, không được import. Hệ thống kiểm tra file rồi nạp dữ liệu vào trang tạo quiz để giáo viên xem, sửa và bấm **Tạo quiz**. Giữ nguyên tên sheet và tiêu đề cột; `correctOption` đánh số từ 1, câu tự luận để trống các cột đáp án. Hạn link, nếu có, dùng ISO 8601 kèm múi giờ. Giới hạn file là 2 MB và 200 câu hỏi. Ảnh đề bài được thêm trên trang tạo quiz sau khi nhập file.

Quiz mới cần một môn học và ít nhất một lớp. Mỗi lớp có hạn truy cập riêng; giáo viên có thể thêm lớp hoặc đổi hạn khi sửa quiz. Học sinh dùng một link chung, nhập họ tên và chọn lớp trước khi làm. File Excel chỉ chứa nội dung câu hỏi; môn học và lớp được gán trên trang tạo quiz sau khi nhập.
Trang giáo viên mở tạo quiz, xem chi tiết và sửa quiz trên các trang riêng. Nút **Nhập Excel** ở danh sách mở bộ chọn file; sau khi kiểm tra thành công, hệ thống chuyển tới trang tạo quiz với dữ liệu đã nạp.

## Triển khai bằng Docker Compose

Tạo `.env` từ `.env.example`, đặt `POSTGRES_PASSWORD` thành chuỗi dài, an toàn cho URL PostgreSQL và `SESSION_SECRET` thành giá trị ngẫu nhiên tối thiểu 32 ký tự. `COOKIE_SECURE=false` giúp chạy HTTP ở máy cá nhân; chuyển thành `true` khi triển khai sau HTTPS. Cập nhật `DATABASE_URL` cho môi trường chạy trực tiếp trên máy phát triển; Docker Compose tự tạo URL nội bộ từ thông tin PostgreSQL. Sau đó:

```sh
docker compose up -d --build
docker compose exec api node dist/db/seed-admin.js
```

Compose chạy PostgreSQL, API (tự áp dụng migration khi khởi động), web và Nginx reverse proxy. Proxy được bind vào `127.0.0.1:8080`; đặt reverse proxy TLS trên VPS trước địa chỉ này để cookie phiên bảo mật hoạt động. Nginx chuyển `/api/` tới Fastify cùng origin với web.

### Migration

Sau khi sửa schema, tạo migration và đưa file SQL vào Git:

```sh
pnpm db:generate
pnpm db:migrate
```

Trong Compose, migration được áp dụng khi API khởi động. Không sửa các migration đã chạy trên môi trường dùng thật; hãy tạo migration mới.

### Sao lưu và khôi phục

Tạo bản sao lưu PostgreSQL dạng custom:

```sh
docker compose exec -T postgres pg_dump -U quiz -d quiz -Fc > quiz-backup.dump
```

Khôi phục vào database trống:

```sh
docker compose exec -T postgres pg_restore -U quiz -d quiz --clean --if-exists < quiz-backup.dump
```

Lưu bản sao lưu ngoài VPS và kiểm tra quy trình khôi phục định kỳ. Dữ liệu PostgreSQL nằm trong volume `quiz-postgres`. Ảnh đề bài nằm trong volume `quiz-assets`; sao lưu cả volume này để ảnh tiếp tục hiển thị sau khi khôi phục database. Khi chạy BE trực tiếp trên máy phát triển, ảnh nằm trong `quiz-be/uploads` (hoặc thư mục `ASSET_DIR` nếu có cấu hình riêng).

## Triển khai trên Windows qua Cloudflare Tunnel

Xem [hướng dẫn Hyper-V, Ubuntu và Cloudflare Tunnel](docs/windows-hyperv-cloudflare.md) để cài đặt, kiểm tra sau reboot, cập nhật, sao lưu và khôi phục.

Để build và đẩy image lên Docker Hub cho bản cập nhật, chạy `pnpm release:publish` (cả hai), `pnpm release:publish:api` (chỉ API), hoặc `pnpm release:publish:web` (chỉ web) từ thư mục gốc repo.

Nếu có bộ cài riêng với `release/compose.yaml`, lệnh cập nhật image tương ứng trong file đó sau khi push thành công. Có thể dùng `--dry-run` để xem trước lệnh Docker.
