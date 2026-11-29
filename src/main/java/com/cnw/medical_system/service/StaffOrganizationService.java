package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.response.UserAdminResponse;
import com.cnw.medical_system.exception.ApiContractException;
import com.cnw.medical_system.exception.ResourceNotFoundException;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class StaffOrganizationService {
    private final JdbcTemplate jdbc;

    public void validate(Long branchId, Long departmentId, Long roomId) {
        var branch = jdbc.queryForList("SELECT ma_chi_nhanh FROM chinhanh WHERE ma_chi_nhanh=?", Long.class, branchId);
        if (branch.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy chi nhánh");

        var department = jdbc.queryForList("SELECT branch_id FROM drmayday_departments WHERE id=?", Long.class, departmentId);
        if (department.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy ban");
        if (!Objects.equals(department.getFirst(), branchId)) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Ban không thuộc chi nhánh đã chọn");
        }
        if (roomId != null) {
            var room = jdbc.query("""
                    SELECT m.department_id FROM phongkham p
                    LEFT JOIN drmayday_room_metadata m ON m.room_id=p.ma_phong_kham WHERE p.ma_phong_kham=?
                    """, (result, row) -> result.getObject("department_id", Long.class), roomId);
            if (room.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy phòng");
            if (!Objects.equals(room.getFirst(), departmentId)) {
                throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Phòng không thuộc ban đã chọn");
            }
        }
    }

    public void assign(Long accountId, Long branchId, Long departmentId, Long roomId) {
        jdbc.update("""
                INSERT INTO drmayday_staff_assignments (account_id,branch_id,department_id,room_id)
                VALUES (?,?,?,?)
                ON CONFLICT (account_id) DO UPDATE SET branch_id=EXCLUDED.branch_id,
                    department_id=EXCLUDED.department_id, room_id=EXCLUDED.room_id
                """, accountId, branchId, departmentId, roomId);
    }

    public void syncBranch(Long personId, Long branchId) {
        jdbc.update("""
                INSERT INTO nhanvien (ma_nhan_vien, ma_chi_nhanh) VALUES (?,?)
                ON CONFLICT (ma_nhan_vien) DO UPDATE SET ma_chi_nhanh=EXCLUDED.ma_chi_nhanh
                """, personId, branchId);
    }

    public UserAdminResponse hydrate(UserAdminResponse response) {
        jdbc.query("""
                SELECT branch_id,department_id,room_id FROM drmayday_staff_assignments WHERE account_id=?
                """, result -> {
            response.setBranchId(result.getObject("branch_id", Long.class));
            response.setDepartmentId(result.getObject("department_id", Long.class));
            response.setRoomId(result.getObject("room_id", Long.class));
        }, response.getUserId());
        return response;
    }
}
