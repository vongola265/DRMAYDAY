# Chạy bộ API test của lớp

Cần Java 21, Node.js, Python 3 và PostgreSQL local với quyền tạo database. Script tạo PostgreSQL test mới trên loopback, chạy backend bằng profile Spring test tại /api rồi xóa database đã tạo. Có thể cấu hình PGUSER, PGPASSWORD, MAYDAY_TEST_PG_PORT và MAYDAY_TEST_HTTP_PORT.

Chạy toàn bộ Jest từ bản clone gốc của lớp.

    bash scripts/mayday-test/run.sh /duong-dan/mayday-test

Chạy riêng một tuần.

    bash scripts/mayday-test/run.sh /duong-dan/mayday-test --runTestsByPath tests/integration/week1/auth.integration.js

Script in đường dẫn nhật ký server, nhật ký Jest và results.json.

DB kiểm thử được dựng từ [schema DB chung](../../database/shared-schema/schema.sql), dữ liệu danh mục trong [seed-catalogs.sql](../../database/shared-schema/seed-catalogs.sql) và [postgres.sql](postgres.sql) (một bộ câu hỏi sàng lọc đang dùng, một bác sĩ fixture). Không chạy bộ test này trên DB chung hay bản deploy.

Profile `test` dùng tiền tố /api và ghi OTP ra nhật ký server để adapter đọc lại. Bản dùng DB chung không có móc giả lập lỗi SMS, lỗi lưu trữ hay tua đồng hồ, nên các ca kiểm thử cần các móc đó sẽ không qua. Một số ca khác trượt theo thiết kế vì trigger của DB chung chặn, ví dụ quản trị viên tạo hoặc sửa mẫu bệnh án, hay sửa câu hỏi của mẫu đã phát hành.
