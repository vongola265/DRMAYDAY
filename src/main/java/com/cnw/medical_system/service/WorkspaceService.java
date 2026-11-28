package com.cnw.medical_system.service;

import com.cnw.medical_system.exception.ApiContractException;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class WorkspaceService {
    private final MaydayAuthService auth;
    private final JdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public Map<String, Object> session(String authorization) {
        var account = auth.requireAccount(authorization);
        var person = account.getNguoi();
        String role = account.getVaiTro().getTenVaiTro();
        boolean patient = "benh_nhan".equals(role) || "patient".equals(role);
        var user = Map.of("id", person.getMaNguoi(), "account_id", account.getMaTaiKhoan(),
                "full_name", person.getHoTen(), "phone", person.getSoDienThoai(), "role_name", role,
                "kind", patient ? "patient" : "staff");
        return Map.of("user", user);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> patients(String authorization) {
        if (!auth.isStaff(auth.requireAccount(authorization))) {
            throw new ApiContractException(HttpStatus.FORBIDDEN, "1009", "Danh sách bệnh nhân dành cho nhân viên y tế");
        }
        return jdbc.query("""
                SELECT b.ma_benh_nhan AS id,n.ho_ten AS full_name,n.so_dien_thoai AS phone
                FROM benhnhan b JOIN nguoi n ON n.ma_nguoi=b.ma_benh_nhan
                ORDER BY n.ho_ten,b.ma_benh_nhan LIMIT 200
                """, (row, index) -> Map.<String, Object>of("id", row.getLong("id"),
                "full_name", row.getString("full_name"), "phone", row.getString("phone")));
    }
}
