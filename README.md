# DrMayDay

Repo chính của ứng dụng: https://github.com/vongola265/DRMAYDAY.

## Cấu trúc code

| Phần | Thư mục | Công nghệ |
| --- | --- | --- |
| Backend | `src/main/java/com/cnw/medical_system/` | Java 21, Spring Boot |
| Frontend | `frontend/src/` | React, TypeScript, Vite |
| Kiểm thử API | `scripts/mayday-test/` | Bộ API test của lớp, chạy trên DB kiểm thử dựng từ schema chung |
| Kiểm thử giao diện | `frontend/tests/` | Playwright, API mô phỏng |
| Schema DB chung | `database/shared-schema/` | Bản sao schema PostgreSQL dùng chung và dữ liệu danh mục |

## Kiểm tra trước khi đưa code lên

Dùng JDK 21 (`JAVA_HOME` trỏ tới JDK 21), rồi chạy tại thư mục gốc repo:

```sh
sh mvnw test
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend run test:ui
```

Bộ kiểm thử giao diện sử dụng Google Chrome đã cài trên máy. Có thể đặt
`CHROME_PATH` để chỉ định đường dẫn trình duyệt. Các API trong bộ kiểm thử
Playwright được mô phỏng; chúng không ghi dữ liệu vào backend thật. Bộ API test
của lớp chạy theo hướng dẫn trong [scripts/mayday-test](scripts/mayday-test/README.md).

## Database

Bản triển khai dùng PostgreSQL dùng chung của lớp. Backend chỉ đọc ghi dữ liệu
(không tạo bảng) và kiểm tra khớp schema khi khởi động (`ddl-auto=validate`).
Các ràng buộc nghiệp vụ như quyền sửa mẫu, quyền ghi bệnh án do trigger trong DB
chung thực hiện; backend đặt người thao tác cho mỗi giao dịch ghi qua
`mayday.ma_nguoi`.

Chạy local: dựng DB riêng rồi khởi động profile `local`.

```sh
createdb mayday_test
psql -d mayday_test -f database/shared-schema/schema.sql
psql -d mayday_test -f database/shared-schema/seed-catalogs.sql
MAYDAY_JWT_SECRET=<chuỗi ít nhất 32 byte> sh mvnw spring-boot:run -Dspring-boot.run.profiles=local
```

Biến môi trường của backend khi triển khai:

| Biến | Ý nghĩa |
| --- | --- |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://<host>:6432/mayday?sslmode=disable&prepareThreshold=0` (PgBouncer cần `prepareThreshold=0`) |
| `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | Tài khoản DB do nhóm DB cấp |
| `MAYDAY_JWT_SECRET` | Khóa ký JWT, ít nhất 32 byte, giữ cố định giữa các lần deploy |
| `MAYDAY_STORAGE_S3_ENDPOINT`, `_BUCKET`, `_REGION`, `_ACCESS_KEY`, `_SECRET_KEY` | Kho ảnh tương thích S3 (R2, Supabase Storage, MinIO). Bỏ trống thì ảnh lưu trên đĩa của máy chủ và mất khi khởi động lại |
| `MAYDAY_SMS_LOG_ONLY=true` hoặc các biến Twilio | Cách gửi OTP khôi phục mật khẩu, xem [docs/password-recovery-sms.md](docs/password-recovery-sms.md) |

## Chạy frontend ở local

```sh
npm --prefix frontend run dev
```

Frontend mặc định dùng API Java ở `http://127.0.0.1:8081`. Để đổi địa chỉ,
đặt `MAYDAY_API_TARGET` trong `frontend/.env.local`.

## Triển khai

- Frontend chính thức: https://drmayday-demo.vercel.app/.
- Dự án Vercel: `drmayday-demo`, thư mục nguồn là `frontend/` của repo này.
- `frontend/vercel.json` là cấu hình deploy chính; build giao diện Java và
  chuyển tiếp API tới `https://drmayday-backend-merge.onrender.com`.
- Backend dùng `Dockerfile` tại thư mục gốc và `deployment/render-entrypoint.sh`.

Commit và push nhánh trước khi deploy để có thể đối chiếu bản đang chạy với
code trên GitHub. Khi deploy bằng Vercel CLI, chạy từ `frontend/` để Vercel đọc
đúng cấu hình:

```sh
cd frontend
npx vercel deploy --prod --project drmayday-demo --build-env VITE_MAYDAY_BACKEND=java
```

Tạo PR từ nhánh làm việc vào nhánh đích đã thống nhất; không commit trực tiếp
lên `main` hoặc `develop`. Quy chuẩn backend xem tại [GUIDELINES.md](GUIDELINES.md).
link web deploy : https://drmayday-demo.vercel.app/
