package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.response.UserAdminResponse;
import com.cnw.medical_system.exception.ApiContractException;
import com.cnw.medical_system.exception.ResourceNotFoundException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Phân công nhân viên: bảng nhanvien (chi nhánh, khoa phòng, phòng khám) của DB chung. */
@Service
@RequiredArgsConstructor
public class StaffOrganizationService {
    private final JdbcTemplate jdbc;

    public void validate(Long branchId, Long departmentId, Long roomId) {
        if (jdbc.queryForList("SELECT 1 FROM chinhanh WHERE ma_chi_nhanh=?", Integer.class, branchId).isEmpty()) {
            throw new ResourceNotFoundException("Không tìm thấy chi nhánh");
        }
        if (departmentId != null) {
            var department = jdbc.queryForList("SELECT ma_chi_nhanh FROM khoaphong WHERE ma_khoa_phong=?", Long.class, departmentId);
            if (department.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy khoa phòng");
            if (!Objects.equals(department.getFirst(), branchId)) {
                throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Khoa phòng không thuộc chi nhánh đã chọn");
            }
        }
        if (roomId != null) {
            if (departmentId == null) throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Chọn khoa phòng trước khi chọn phòng khám");
            var room = jdbc.query("SELECT ma_khoa_phong FROM phongkham WHERE ma_phong_kham=?",
                    (rs, n) -> rs.getObject(1, Long.class), roomId);
            if (room.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy phòng khám");
            if (!Objects.equals(room.getFirst(), departmentId)) {
                throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Phòng khám không thuộc khoa phòng đã chọn");
            }
        }
    }

    /** Ghi phân công cho người (ma_nguoi = ma_nhan_vien). */
    public void assign(long personId, Long branchId, Long departmentId, Long roomId) {
        jdbc.update("""
                INSERT INTO nhanvien (ma_nhan_vien, ma_chi_nhanh, ma_khoa_phong, ma_phong_kham) VALUES (?,?,?,?)
                ON CONFLICT (ma_nhan_vien) DO UPDATE SET ma_chi_nhanh=EXCLUDED.ma_chi_nhanh,
                    ma_khoa_phong=EXCLUDED.ma_khoa_phong, ma_phong_kham=EXCLUDED.ma_phong_kham
                """, personId, branchId, departmentId, roomId);
    }

    public List<Long> accountsAt(Long branchId, Long departmentId, Long roomId) {
        for (Long id : new Long[]{branchId, departmentId, roomId}) {
            if (id != null && id <= 0) throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Mã đơn vị phải là số dương");
        }
        return jdbc.queryForList("""
                SELECT t.ma_tai_khoan FROM nhanvien n JOIN taikhoan t ON t.ma_nguoi=n.ma_nhan_vien
                WHERE (CAST(? AS bigint) IS NULL OR n.ma_chi_nhanh=?)
                  AND (CAST(? AS bigint) IS NULL OR n.ma_khoa_phong=?)
                  AND (CAST(? AS bigint) IS NULL OR n.ma_phong_kham=?)
                """, Long.class, branchId, branchId, departmentId, departmentId, roomId, roomId);
    }

    public Map<String, Object> describe(long personId) {
        return jdbc.queryForList("""
                SELECT b.ten_chi_nhanh AS branch, d.ten_khoa_phong AS department, r.ten_phong_kham AS room
                FROM nhanvien n
                JOIN chinhanh b ON b.ma_chi_nhanh=n.ma_chi_nhanh
                LEFT JOIN khoaphong d ON d.ma_khoa_phong=n.ma_khoa_phong
                LEFT JOIN phongkham r ON r.ma_phong_kham=n.ma_phong_kham
                WHERE n.ma_nhan_vien=?
                """, personId).stream().findFirst().orElseGet(Map::of);
    }

    public UserAdminResponse hydrate(UserAdminResponse response) {
        jdbc.query("""
                SELECT n.ma_chi_nhanh, n.ma_khoa_phong, n.ma_phong_kham
                FROM nhanvien n JOIN taikhoan t ON t.ma_nguoi=n.ma_nhan_vien WHERE t.ma_tai_khoan=?
                """, rs -> {
            response.setBranchId(rs.getObject(1, Long.class));
            response.setDepartmentId(rs.getObject(2, Long.class));
            response.setRoomId(rs.getObject(3, Long.class));
        }, response.getUserId());
        return response;
    }
}
