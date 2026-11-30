# Chạy bộ API test của lớp

Cần Java 21, Node.js, Python 3 và PostgreSQL local với quyền tạo database. Script tạo PostgreSQL test mới trên loopback, chạy backend bằng profile Spring test tại /api rồi xóa database đã tạo. Có thể cấu hình PGUSER, PGPASSWORD, MAYDAY_TEST_PG_PORT và MAYDAY_TEST_HTTP_PORT.

Chạy toàn bộ Jest từ bản clone gốc của lớp.

    bash scripts/mayday-test/run.sh /duong-dan/mayday-test

Chạy riêng một tuần.

    bash scripts/mayday-test/run.sh /duong-dan/mayday-test --runTestsByPath tests/integration/week1/auth.integration.js

Script in đường dẫn nhật ký server, nhật ký Jest và results.json.

Profile triển khai dùng tiền tố /api/v1. Cấu hình SPRING_DATASOURCE_URL, SPRING_DATASOURCE_USERNAME, SPRING_DATASOURCE_PASSWORD và MAYDAY_JWT_SECRET ổn định với ít nhất 32 byte. [backend-integration.sql](../../docs/backend-integration.sql) bổ sung bảng và cột ứng dụng trên PostgreSQL có schema Mayday. Bộ nhận OTP dùng cho Jest hoạt động trong profile test khi MAYDAY_TEST_FIXTURES_ENABLED=true.
