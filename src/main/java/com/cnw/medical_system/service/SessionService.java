package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Phiên đăng nhập lưu trong phiendangnhap/refreshtoken; thu hồi phiên thay cho danh sách đen trong RAM. */
@Service
@RequiredArgsConstructor
public class SessionService {
    public record Opened(long id, OffsetDateTime expiresAt) {}
    public record Active(long accountId, String username, String role, boolean enabled, boolean revoked) {}

    private final JdbcTemplate jdbc;
    private final SecureRandom random = new SecureRandom();

    @Transactional
    public Opened open(TaiKhoan account, String device, String ip) {
        byte[] refresh = new byte[32];
        random.nextBytes(refresh);
        Long id = jdbc.queryForObject("SELECT fn_tao_phien_dang_nhap(?, ?, 'WEB', ?, CAST(? AS inet))", Long.class,
                account.getMaTaiKhoan(), sha256(refresh), device(device), validIp(ip));
        OffsetDateTime expires = jdbc.queryForObject(
                "SELECT thoi_diem_het_han FROM phiendangnhap WHERE ma_phien_dang_nhap=?", OffsetDateTime.class, id);
        return new Opened(id, expires);
    }

    public Optional<Active> find(long sessionId) {
        return jdbc.query("""
                SELECT t.ma_tai_khoan, t.ten_dang_nhap, v.ten_vai_tro, t.trang_thai_hoat_dong,
                       (p.thoi_diem_thu_hoi IS NOT NULL OR p.thoi_diem_het_han <= now()) AS revoked
                FROM phiendangnhap p
                JOIN taikhoan t ON t.ma_tai_khoan=p.ma_tai_khoan
                JOIN vaitro v ON v.ma_vai_tro=t.ma_vai_tro
                WHERE p.ma_phien_dang_nhap=?
                """, (rs, n) -> new Active(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getBoolean(4), rs.getBoolean(5)),
                sessionId).stream().findFirst();
    }

    @Transactional
    public void revoke(long sessionId, long accountId, long personId) {
        jdbc.queryForObject("SELECT fn_thu_hoi_phien(?, ?, 'DANG_XUAT', ?)", Boolean.class, sessionId, accountId, personId);
    }

    static byte[] sha256(byte[] value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    static byte[] sha256(String value) {
        return sha256(value.getBytes(StandardCharsets.UTF_8));
    }

    private static String device(String userAgent) {
        if (userAgent == null || userAgent.isBlank()) return null;
        String clean = userAgent.strip();
        return clean.length() > 150 ? clean.substring(0, 150) : clean;
    }

    private static String validIp(String ip) {
        return ip != null && ip.matches("[0-9a-fA-F:.]{2,45}") ? ip : null;
    }
}
