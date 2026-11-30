package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import com.cnw.medical_system.repository.TaiKhoanRepository;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class MaydayAuthService {
    private static final Set<String> STAFF = Set.of("admin", "director", "bac_si", "doctor", "dieu_duong", "nurse");
    private static final Set<String> ADMINS = Set.of("admin", "director");
    private final TaiKhoanRepository accounts;

    public TaiKhoan requireAccount(String authorization) {
        var principal = SecurityContextHolder.getContext().getAuthentication();
        if (authorization == null || principal == null || !principal.isAuthenticated()) {
            throw new MaydayApiException("9998", "Thiếu hoặc sai token xác thực");
        }
        return accounts.findByTenDangNhap(principal.getName())
                .filter(account -> Boolean.TRUE.equals(account.getTrangThaiHoatDong()))
                .orElseThrow(() -> new MaydayApiException("9998", "Tài khoản không còn hiệu lực"));
    }

    public boolean isStaff(TaiKhoan account) {
        return STAFF.contains(role(account));
    }

    public boolean isDoctor(TaiKhoan account) {
        String role = role(account);
        return "bac_si".equals(role) || "doctor".equals(role);
    }

    public boolean isAdmin(TaiKhoan account) {
        return ADMINS.contains(role(account));
    }

    private String role(TaiKhoan account) {
        return account.getVaiTro().getTenVaiTro().toLowerCase(Locale.ROOT);
    }
}
