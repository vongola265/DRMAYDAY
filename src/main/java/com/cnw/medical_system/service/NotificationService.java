package com.cnw.medical_system.service;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Hộp thư thông báo trên thongbao; thiết bị nhận đẩy trên thietbinhanthongbao. */
@Service
@RequiredArgsConstructor
public class NotificationService {
    public static final String APP = "DRMAYDAY";
    private final JdbcTemplate jdbc;

    /** Gửi thông báo hệ thống cho mọi tài khoản của người nhận (bệnh nhân có thể có một tài khoản). */
    @Transactional
    public void recordEvent(long person, long record, String title) {
        jdbc.update("""
                INSERT INTO thongbao (ma_tai_khoan, ma_loai_thong_bao, ma_ung_dung, tieu_de, du_lieu)
                SELECT ma_tai_khoan, 'HE_THONG', ?, ?, jsonb_build_object('record_id', ?::bigint)
                FROM taikhoan WHERE ma_nguoi=? AND trang_thai_hoat_dong
                """, APP, title, record, person);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(long account, int page, boolean unreadOnly) {
        if (page < 1) throw new MaydayApiException("1004", "Trang không hợp lệ");
        int size = 20;
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT ma_thong_bao AS id, ma_loai_thong_bao AS type, tieu_de AS title, noi_dung AS content,
                       CAST(du_lieu->>'record_id' AS bigint) AS record_id, thoi_diem_tao AS created_at, thoi_diem_doc AS read_at
                FROM thongbao WHERE ma_tai_khoan=? AND thoi_diem_xoa IS NULL AND (NOT ? OR thoi_diem_doc IS NULL)
                ORDER BY thoi_diem_tao DESC, ma_thong_bao DESC LIMIT ? OFFSET ?
                """, account, unreadOnly, size + 1, (page - 1L) * size);
        Integer unread = jdbc.queryForObject(
                "SELECT count(*) FROM thongbao WHERE ma_tai_khoan=? AND thoi_diem_xoa IS NULL AND thoi_diem_doc IS NULL",
                Integer.class, account);
        return Map.of("items", rows.subList(0, Math.min(size, rows.size())), "has_next", rows.size() > size, "unread", unread);
    }

    @Transactional
    public void read(long account, long id) {
        Boolean changed = jdbc.queryForObject("SELECT fn_danh_dau_da_doc(?, ?)", Boolean.class, id, account);
        if (!Boolean.TRUE.equals(changed)) ensureOwned(account, id);
    }

    @Transactional
    public void readAll(long account) {
        jdbc.queryForObject("SELECT fn_danh_dau_doc_tat_ca(?, NULL)::text", String.class, account);
    }

    @Transactional
    public void remove(long account, long id) {
        Boolean removed = jdbc.queryForObject("SELECT fn_xoa_thong_bao(?, ?)", Boolean.class, id, account);
        if (!Boolean.TRUE.equals(removed)) throw new MaydayApiException("9992", "Không tìm thấy thông báo");
    }

    @Transactional
    public Map<String, Object> registerDevice(long account, Long session, String token, String deviceType) {
        if (token == null || token.isBlank() || token.length() > 4096) throw new MaydayApiException("1002", "Thiếu fcm_token");
        String platform = deviceType == null ? "WEB" : deviceType.strip().toUpperCase(Locale.ROOT);
        if (!List.of("ANDROID", "IOS", "WEB").contains(platform)) throw new MaydayApiException("1004", "device_type phải là android, ios hoặc web");
        Long id = jdbc.queryForObject("SELECT fn_dang_ky_thiet_bi(?, ?, 'FCM', ?, ?, ?)", Long.class,
                account, APP, token.strip(), platform, session);
        return Map.of("device_id", id);
    }

    private void ensureOwned(long account, long id) {
        Integer found = jdbc.queryForObject("SELECT count(*) FROM thongbao WHERE ma_thong_bao=? AND ma_tai_khoan=? AND thoi_diem_xoa IS NULL",
                Integer.class, id, account);
        if (found == null || found == 0) throw new MaydayApiException("9992", "Không tìm thấy thông báo");
    }
}
