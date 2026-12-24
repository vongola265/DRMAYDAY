package com.cnw.medical_system.service;

import com.cnw.medical_system.exception.ApiContractException;
import java.security.SecureRandom;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Mã khôi phục mật khẩu: băm SHA-256 và lưu trong makhoiphuc qua các hàm của DB chung. */
@Service
@RequiredArgsConstructor
public class OtpService {
    private final JdbcTemplate jdbc;
    private final ObjectProvider<OtpDelivery> deliveries;
    private final SecureRandom random = new SecureRandom();

    @Transactional
    public void send(String username, String ip) {
        OtpDelivery delivery = deliveries.getIfAvailable();
        if (delivery == null) {
            throw new ApiContractException(HttpStatus.SERVICE_UNAVAILABLE, "9999", "Dịch vụ gửi OTP chưa được cấu hình");
        }
        String code = String.valueOf(100000 + random.nextInt(900000));
        var result = jdbc.queryForMap("""
                SELECT ket_qua, dia_chi_gui FROM fn_tao_ma_khoi_phuc(?, ?, CAST(? AS inet), interval '10 minutes')
                """, username, SessionService.sha256(code), ip != null && ip.matches("[0-9a-fA-F:.]{2,45}") ? ip : null);
        switch (String.valueOf(result.get("ket_qua"))) {
            case "OK" -> delivery.deliver((String) result.get("dia_chi_gui"), code);
            case "CHO_GUI_LAI" -> throw new ApiContractException(HttpStatus.TOO_MANY_REQUESTS, "1009",
                    "Vui lòng chờ 1 phút trước khi yêu cầu mã mới");
            case "QUA_GIOI_HAN" -> throw new ApiContractException(HttpStatus.FORBIDDEN, "1009",
                    "Bạn đã yêu cầu OTP quá số lần cho phép");
            default -> throw new ApiContractException(HttpStatus.NOT_FOUND, "9992", "Số điện thoại chưa được đăng ký trên hệ thống");
        }
    }

    /** Đặt lại mật khẩu nếu mã đúng; trigger của DB tự thu hồi mọi phiên đăng nhập cũ. */
    @Transactional(noRollbackFor = ApiContractException.class)
    public void reset(String username, String code, String passwordHash) {
        String result = jdbc.queryForObject("SELECT fn_dat_lai_mat_khau(?, ?, ?)", String.class,
                username, SessionService.sha256(code), passwordHash);
        if (!"OK".equals(result)) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "9993", switch (String.valueOf(result)) {
                case "HET_HAN" -> "Mã OTP đã hết hạn";
                case "HET_LUOT" -> "Nhập sai mã OTP quá số lần cho phép";
                default -> "Mã OTP không chính xác hoặc đã hết hạn";
            });
        }
    }
}
