-- Migration bổ sung 2 bảng cho tính năng Thông báo đẩy (SLIDE 10)
-- Chạy script này trên PostgreSQL trước khi khởi động Spring Boot (do ddl-auto = validate)

CREATE TABLE IF NOT EXISTS public.user_fcm_tokens (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ma_tai_khoan       BIGINT NOT NULL,
    fcm_token          TEXT NOT NULL,
    device_type        VARCHAR(50),
    thoi_diem_tao      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    thoi_diem_cap_nhat TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fcm_taikhoan FOREIGN KEY (ma_tai_khoan)
        REFERENCES public.taikhoan (ma_tai_khoan) ON DELETE CASCADE,
    CONSTRAINT uq_fcm_taikhoan_token UNIQUE (ma_tai_khoan, fcm_token)
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ma_tai_khoan       BIGINT NOT NULL,
    title              VARCHAR(255) NOT NULL,
    body               TEXT NOT NULL,
    type               VARCHAR(50),
    reference_id       BIGINT,
    is_read            BOOLEAN NOT NULL DEFAULT FALSE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_taikhoan FOREIGN KEY (ma_tai_khoan)
        REFERENCES public.taikhoan (ma_tai_khoan) ON DELETE CASCADE
);
