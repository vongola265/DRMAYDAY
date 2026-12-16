# DrMayDay

Repo chính của ứng dụng: https://github.com/vongola265/DRMAYDAY.

## Cấu trúc code

| Phần | Thư mục | Công nghệ |
| --- | --- | --- |
| Backend | `src/main/java/com/cnw/medical_system/` | Java 21, Spring Boot |
| Frontend | `frontend/src/` | React, TypeScript, Vite |
| Kiểm thử API | `src/test/` | Spring Boot, MockMvc, H2 |
| Kiểm thử giao diện | `frontend/tests/` | Playwright, API mô phỏng |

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
Playwright được mô phỏng; chúng không ghi dữ liệu vào backend thật. Kiểm thử
Spring Boot sử dụng database H2 trong bộ nhớ.

## Chạy frontend ở local

```sh
npm --prefix frontend run dev
```

Frontend mặc định dùng API Java ở `http://127.0.0.1:8081`. Để đổi địa chỉ,
đặt `MAYDAY_API_TARGET` trong `frontend/.env.local`. Cấu hình kết nối database
của backend phải được chuẩn bị riêng; giữ `spring.jpa.hibernate.ddl-auto=validate`.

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
