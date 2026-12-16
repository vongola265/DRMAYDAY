package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import com.cnw.medical_system.repository.TaiKhoanRepository;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

/** Vai trò cố định của DB chung: 1 admin, 2 bac_si, 3 dieu_duong, 4 benh_nhan. */
@Service
@RequiredArgsConstructor
public class MaydayAuthService {
    public static final String ADMIN = "admin";
    public static final String DOCTOR = "bac_si";
    public static final String NURSE = "dieu_duong";
    public static final String PATIENT = "benh_nhan";
    private static final Set<String> STAFF = Set.of(ADMIN, DOCTOR, NURSE);

    private final TaiKhoanRepository accounts;

    public TaiKhoan requireAccount(String authorization) {
        return current();
    }

    public TaiKhoan current() {
        var principal = SecurityContextHolder.getContext().getAuthentication();
        if (principal == null || !principal.isAuthenticated()) {
            throw new MaydayApiException("9998", "Thiếu hoặc sai token xác thực");
        }
        return accounts.findByTenDangNhap(principal.getName())
                .filter(account -> Boolean.TRUE.equals(account.getTrangThaiHoatDong()))
                .orElseThrow(() -> new MaydayApiException("9998", "Tài khoản không còn hiệu lực"));
    }

    public boolean isStaff(TaiKhoan account) { return STAFF.contains(role(account)); }
    public boolean isDoctor(TaiKhoan account) { return DOCTOR.equals(role(account)); }
    public boolean isNurse(TaiKhoan account) { return NURSE.equals(role(account)); }
    public boolean isAdmin(TaiKhoan account) { return ADMIN.equals(role(account)); }
    public boolean isPatient(TaiKhoan account) { return PATIENT.equals(role(account)); }

    public static String role(TaiKhoan account) {
        return account.getVaiTro().getTenVaiTro().toLowerCase(Locale.ROOT);
    }
}
