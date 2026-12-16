package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.exception.ApiContractException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** Chi nhánh, khoa/phòng ban (khoaphong) và phòng khám trên schema chung. Ghi chỉ dành cho quản trị viên (SecurityConfig). */
@RestController
@RequiredArgsConstructor
public class OrganizationController {
    private static final String BRANCH = """
            SELECT ma_chi_nhanh AS id, ten_chi_nhanh AS name, dia_chi AS address, COALESCE(so_dien_thoai, '') AS phone,
                   trang_thai AS active FROM chinhanh""";
    private static final String DEPARTMENT = """
            SELECT ma_khoa_phong AS id, ten_khoa_phong AS name, loai_khoa AS type, mo_ta AS description,
                   ma_chi_nhanh AS branch_id FROM khoaphong""";
    private static final String ROOM = """
            SELECT p.ma_phong_kham AS id, p.ten_phong_kham AS name, p.ma_chi_nhanh AS branch_id,
                   p.ma_khoa_phong AS department_id, k.ten_khoa_phong AS department_name
            FROM phongkham p LEFT JOIN khoaphong k ON k.ma_khoa_phong=p.ma_khoa_phong""";
    private final JdbcTemplate jdbc;

    // ---------- chi nhánh ----------

    @GetMapping("/branches")
    public ApiResponse<List<Map<String, Object>>> branches() {
        return ApiResponse.ok(jdbc.queryForList(BRANCH + " ORDER BY ma_chi_nhanh"));
    }

    @GetMapping("/branches/{id}")
    public ApiResponse<Map<String, Object>> branch(@PathVariable String id) {
        return ApiResponse.ok(one(BRANCH + " WHERE ma_chi_nhanh=?", id(id), "Không tìm thấy chi nhánh"));
    }

    @PostMapping("/branches")
    @Transactional
    public ApiResponse<Map<String, Object>> createBranch(@RequestBody(required = false) ObjectNode body) {
        require(body);
        String name = name(body, "name", true), address = text(body, "address", 255, true), phone = phone(body, true);
        unique("SELECT count(*) FROM chinhanh WHERE lower(ten_chi_nhanh)=lower(?)", name, null, "Tên chi nhánh đã tồn tại");
        Long id = jdbc.queryForObject("INSERT INTO chinhanh (ten_chi_nhanh, dia_chi, so_dien_thoai) VALUES (?,?,?) RETURNING ma_chi_nhanh",
                Long.class, name, address, phone);
        return branch(String.valueOf(id));
    }

    @PutMapping("/branches/{id}")
    @Transactional
    public ApiResponse<Map<String, Object>> updateBranch(@PathVariable String id, @RequestBody(required = false) ObjectNode body) {
        long key = id(id);
        branch(id);
        require(body);
        if (body.has("name")) {
            String name = name(body, "name", true);
            unique("SELECT count(*) FROM chinhanh WHERE lower(ten_chi_nhanh)=lower(?) AND ma_chi_nhanh<>?", name, key, "Tên chi nhánh đã tồn tại");
            jdbc.update("UPDATE chinhanh SET ten_chi_nhanh=? WHERE ma_chi_nhanh=?", name, key);
        }
        if (body.has("address")) jdbc.update("UPDATE chinhanh SET dia_chi=? WHERE ma_chi_nhanh=?", text(body, "address", 255, true), key);
        if (body.has("phone")) jdbc.update("UPDATE chinhanh SET so_dien_thoai=? WHERE ma_chi_nhanh=?", phone(body, true), key);
        if (body.has("active")) {
            if (!body.path("active").isBoolean()) throw error("1003", "active phải là true/false");
            jdbc.update("UPDATE chinhanh SET trang_thai=? WHERE ma_chi_nhanh=?", body.path("active").asBoolean(), key);
        }
        return branch(id);
    }

    @DeleteMapping("/branches/{id}")
    @Transactional
    public ApiResponse<Map<String, Object>> deleteBranch(@PathVariable String id) {
        long key = id(id);
        branch(id);
        Integer used = jdbc.queryForObject("""
                SELECT (SELECT count(*) FROM khoaphong WHERE ma_chi_nhanh=?) + (SELECT count(*) FROM phongkham WHERE ma_chi_nhanh=?)
                     + (SELECT count(*) FROM nhanvien WHERE ma_chi_nhanh=?)""", Integer.class, key, key, key);
        if (used != null && used > 0) throw new ApiContractException("1009", 403, "Chi nhánh đang có khoa, phòng hoặc nhân viên; hãy ngừng hoạt động thay vì xóa");
        jdbc.update("DELETE FROM chinhanh WHERE ma_chi_nhanh=?", key);
        return ApiResponse.ok(Map.of());
    }

    // ---------- khoa / phòng ban ----------

    @GetMapping("/departments")
    public Map<String, Object> departments(@RequestParam(name = "branch_id", required = false) String branchId) {
        List<Map<String, Object>> rows = branchId == null ? jdbc.queryForList(DEPARTMENT + " ORDER BY ma_khoa_phong")
                : jdbc.queryForList(DEPARTMENT + " WHERE ma_chi_nhanh=? ORDER BY ma_khoa_phong", id(branchId));
        return Map.of("code", "1000", "message", "OK", "data", rows, "total", rows.size());
    }

    @GetMapping("/departments/{id}")
    public ApiResponse<Map<String, Object>> department(@PathVariable String id) {
        return ApiResponse.ok(one(DEPARTMENT + " WHERE ma_khoa_phong=?", id(id), "Không tìm thấy khoa"));
    }

    @PostMapping("/departments")
    @Transactional
    public ApiResponse<Map<String, Object>> createDepartment(@RequestBody(required = false) ObjectNode body) {
        require(body);
        String name = name(body, "name", true);
        long branch = number(body, "branch_id", true);
        branch(String.valueOf(branch));
        unique("SELECT count(*) FROM khoaphong WHERE lower(ten_khoa_phong)=lower(?) AND ma_chi_nhanh=?", name, branch, "Tên khoa đã tồn tại trong chi nhánh");
        String type = body.has("type") ? text(body, "type", 50, true) : "Lâm sàng";
        Long id = jdbc.queryForObject("""
                INSERT INTO khoaphong (ten_khoa_phong, loai_khoa, mo_ta, ma_chi_nhanh) VALUES (?,?,?,?) RETURNING ma_khoa_phong
                """, Long.class, name, type, text(body, "description", 500, false), branch);
        return department(String.valueOf(id));
    }

    @PutMapping("/departments/{id}")
    @Transactional
    public ApiResponse<Map<String, Object>> updateDepartment(@PathVariable String id, @RequestBody(required = false) ObjectNode body) {
        long key = id(id);
        Map<String, Object> current = department(id).getData();
        require(body);
        if (body.has("branch_id") && number(body, "branch_id", true) != ((Number) current.get("branch_id")).longValue()) {
            throw error("1004", "Không thể chuyển khoa sang chi nhánh khác khi đã có phòng hoặc nhân viên; hãy tạo khoa mới");
        }
        if (body.has("name")) {
            String name = name(body, "name", true);
            Integer taken = jdbc.queryForObject("SELECT count(*) FROM khoaphong WHERE lower(ten_khoa_phong)=lower(?) AND ma_chi_nhanh=? AND ma_khoa_phong<>?",
                    Integer.class, name, current.get("branch_id"), key);
            if (taken != null && taken > 0) throw new ApiContractException("9996", 409, "Tên khoa đã tồn tại trong chi nhánh");
            jdbc.update("UPDATE khoaphong SET ten_khoa_phong=? WHERE ma_khoa_phong=?", name, key);
        }
        if (body.has("type")) jdbc.update("UPDATE khoaphong SET loai_khoa=? WHERE ma_khoa_phong=?", text(body, "type", 50, true), key);
        if (body.has("description")) jdbc.update("UPDATE khoaphong SET mo_ta=? WHERE ma_khoa_phong=?", text(body, "description", 500, false), key);
        return department(id);
    }

    @DeleteMapping("/departments/{id}")
    @Transactional
    public ApiResponse<Map<String, Object>> deleteDepartment(@PathVariable String id) {
        long key = id(id);
        department(id);
        Integer staff = jdbc.queryForObject("SELECT count(*) FROM nhanvien WHERE ma_khoa_phong=?", Integer.class, key);
        if (staff != null && staff > 0) throw new ApiContractException("1009", 403, "Khoa đang có nhân viên");
        jdbc.update("UPDATE phongkham SET ma_khoa_phong=NULL WHERE ma_khoa_phong=?", key);
        jdbc.update("DELETE FROM khoaphong WHERE ma_khoa_phong=?", key);
        return ApiResponse.ok(Map.of());
    }

    // ---------- phòng khám ----------

    @GetMapping("/rooms")
    public ApiResponse<List<Map<String, Object>>> rooms(@RequestParam(name = "department_id", required = false) String departmentId,
                                                        @RequestParam(name = "branch_id", required = false) String branchId) {
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" WHERE true");
        if (departmentId != null) { where.append(" AND p.ma_khoa_phong=?"); args.add(id(departmentId)); }
        if (branchId != null) { where.append(" AND p.ma_chi_nhanh=?"); args.add(id(branchId)); }
        return ApiResponse.ok(jdbc.queryForList(ROOM + where + " ORDER BY p.ma_phong_kham", args.toArray()));
    }

    @GetMapping("/rooms/{id}")
    public ApiResponse<Map<String, Object>> room(@PathVariable String id) {
        return ApiResponse.ok(one(ROOM + " WHERE p.ma_phong_kham=?", id(id), "Không tìm thấy phòng khám"));
    }

    @PostMapping("/rooms")
    @Transactional
    public ApiResponse<Map<String, Object>> createRoom(@RequestBody(required = false) ObjectNode body) {
        require(body);
        String name = name(body, "name", true);
        long department = number(body, "department_id", true);
        long branch = ((Number) department(String.valueOf(department)).getData().get("branch_id")).longValue();
        Long id = jdbc.queryForObject("INSERT INTO phongkham (ten_phong_kham, ma_chi_nhanh, ma_khoa_phong) VALUES (?,?,?) RETURNING ma_phong_kham",
                Long.class, name, branch, department);
        return room(String.valueOf(id));
    }

    @PutMapping("/rooms/{id}")
    @Transactional
    public ApiResponse<Map<String, Object>> updateRoom(@PathVariable String id, @RequestBody(required = false) ObjectNode body) {
        long key = id(id);
        Map<String, Object> current = room(id).getData();
        require(body);
        if (body.has("name")) jdbc.update("UPDATE phongkham SET ten_phong_kham=? WHERE ma_phong_kham=?", name(body, "name", true), key);
        if (body.has("department_id")) {
            long department = number(body, "department_id", true);
            Object branch = department(String.valueOf(department)).getData().get("branch_id");
            if (!branch.equals(current.get("branch_id"))) throw error("1004", "Khoa thuộc chi nhánh khác với phòng khám");
            jdbc.update("UPDATE phongkham SET ma_khoa_phong=? WHERE ma_phong_kham=?", department, key);
        }
        return room(id);
    }

    @DeleteMapping("/rooms/{id}")
    @Transactional
    public ApiResponse<Map<String, Object>> deleteRoom(@PathVariable String id) {
        long key = id(id);
        room(id);
        jdbc.update("DELETE FROM phongkham WHERE ma_phong_kham=?", key);
        return ApiResponse.ok(Map.of());
    }

    // ---------- kiểm tra ----------

    private Map<String, Object> one(String sql, long id, String missing) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, id);
        if (rows.isEmpty()) throw new ApiContractException("9992", 404, missing);
        return rows.get(0);
    }

    private void unique(String sql, String name, Long other, String message) {
        Integer taken = other == null ? jdbc.queryForObject(sql, Integer.class, name) : jdbc.queryForObject(sql, Integer.class, name, other);
        if (taken != null && taken > 0) throw new ApiContractException("9996", 409, message);
    }

    private static void require(ObjectNode body) {
        if (body == null || body.isEmpty()) throw error("1002", "Thiếu nội dung yêu cầu");
    }

    private static String name(ObjectNode body, String field, boolean required) {
        String value = text(body, field, 150, required);
        if (value != null && value.contains("<")) throw error("1004", field + " không hợp lệ");
        return value;
    }

    private static String text(ObjectNode body, String field, int max, boolean required) {
        JsonNode node = body.path(field);
        if (node.isMissingNode() || node.isNull()) {
            if (required) throw error("1002", "Thiếu trường " + field);
            return null;
        }
        if (!node.isTextual()) throw error("1003", "Kiểu dữ liệu không hợp lệ: " + field);
        String value = node.asText().strip();
        if (value.isEmpty() && required) throw error("1004", field + " không được để trống");
        if (value.length() > max) throw error("1004", field + " vượt giới hạn");
        return value.isEmpty() ? null : value;
    }

    private static String phone(ObjectNode body, boolean required) {
        String value = text(body, "phone", 20, required);
        if (value != null && !value.matches("(?:0[35789]\\d{8}|02\\d{8,9})")) throw error("1004", "Số điện thoại không hợp lệ");
        return value;
    }

    private static long number(ObjectNode body, String field, boolean required) {
        JsonNode node = body.path(field);
        if (node.isMissingNode() || node.isNull()) throw error("1002", "Thiếu trường " + field);
        if (!node.isIntegralNumber()) throw error("1003", field + " phải là số nguyên");
        if (node.asLong() <= 0) throw error("1004", field + " phải là số dương");
        return node.asLong();
    }

    private static long id(String value) {
        if (value == null || !value.matches("-?\\d{1,18}")) throw error("1003", "ID không hợp lệ");
        long id = Long.parseLong(value);
        if (id <= 0) throw error("1004", "ID phải là số dương");
        return id;
    }

    private static ApiContractException error(String code, String message) {
        return new ApiContractException(code, 400, message);
    }
}
