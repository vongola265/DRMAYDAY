package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Đơn thuốc (donthuoc) và cận lâm sàng (chidinhcanlamsang, ketquacanlamsang) gắn với phiên khám mới nhất. */
@Service
@RequiredArgsConstructor
public class CareOrderService {
    private static final String DEFAULT_USE = "Theo chỉ định của bác sĩ";
    private final JdbcTemplate jdbc;
    private final MaydayRecordService records;
    private final NotificationService notifications;

    /** Tổng hợp cho tab lâm sàng: phiên khám, đơn thuốc, kết quả. */
    @Transactional(readOnly = true)
    public Map<String, Object> clinical(long record, TaiKhoan user) {
        return Map.of("visits", records.visits(record, user), "prescriptions", prescriptions(record), "labs", results(record));
    }

    // ---------- đơn thuốc ----------

    @Transactional
    public Map<String, Object> prescribe(long record, TaiKhoan user, Map<String, Object> body) {
        Map<String, Object> row = records.writable(record, user);
        if (!(body.get("items") instanceof List<?> items) || items.isEmpty() || items.size() > 30) {
            throw new MaydayApiException("1002", "Đơn thuốc cần từ 1 đến 30 thuốc");
        }
        Long id = jdbc.queryForObject("""
                INSERT INTO donthuoc (ma_ho_so, ma_phien_kham, ghi_chu_dieu_tri) VALUES (?,?,?) RETURNING ma_don_thuoc
                """, Long.class, record, row.get("visit_id"), text(body.get("notes"), 2000, false, "notes"));
        for (Object item : items) {
            if (!(item instanceof Map<?, ?> line)) throw new MaydayApiException("1003", "Mỗi thuốc phải là object");
            String name = text(line.get("medicine") != null ? line.get("medicine") : line.get("medicine_name"), 255, true, "medicine_name");
            String dosage = text(line.get("dosage"), 100, false, "dosage");
            String frequency = text(line.get("frequency"), 100, false, "frequency");
            String use = dosage == null ? frequency : frequency == null ? dosage : dosage + " · " + frequency;
            if (use != null && use.length() > 100) throw new MaydayApiException("1004", "Liều dùng và tần suất quá dài");
            String duration = text(line.get("duration"), 100, false, "duration");
            String code = jdbc.query("SELECT ma_thuoc FROM thuoc WHERE lower(ten_thuoc)=lower(?) OR ma_thuoc=? LIMIT 1",
                    (rs, n) -> rs.getString(1), name, name).stream().findFirst().orElse(null);
            jdbc.update("""
                    INSERT INTO chitietdonthuoc (ma_don_thuoc, ma_thuoc, ten_thuoc_bo_sung, lieu_dung, thoi_gian_dung)
                    VALUES (?,?,?,?,?)
                    """, id, code, code == null ? name : null, use == null ? DEFAULT_USE : use, duration == null ? DEFAULT_USE : duration);
        }
        notifications.recordEvent(((Number) row.get("ma_benh_nhan")).longValue(), record, "Bác sĩ đã kê đơn thuốc cho BA-" + record);
        return Map.of("prescription_id", id, "visit_id", row.get("visit_id"));
    }

    private List<Map<String, Object>> prescriptions(long record) {
        List<Map<String, Object>> orders = jdbc.queryForList("""
                SELECT ma_don_thuoc AS id, ma_phien_kham AS visit_id, ngay_ke_don AS date, ghi_chu_dieu_tri AS notes,
                       trang_thai_don AS status
                FROM donthuoc WHERE ma_ho_so=? ORDER BY ma_don_thuoc DESC
                """, record);
        for (Map<String, Object> order : orders) {
            order.put("items", jdbc.queryForList("""
                    SELECT c.ma_chi_tiet_don_thuoc AS item_id, COALESCE(t.ten_thuoc, c.ten_thuoc_bo_sung) AS medicine,
                           c.lieu_dung AS dosage, c.thoi_gian_dung AS duration
                    FROM chitietdonthuoc c LEFT JOIN thuoc t ON t.ma_thuoc=c.ma_thuoc
                    WHERE c.ma_don_thuoc=? ORDER BY c.ma_chi_tiet_don_thuoc
                    """, order.get("id")));
        }
        return orders;
    }

    // ---------- chỉ định cận lâm sàng ----------

    @Transactional(readOnly = true)
    public List<Map<String, Object>> catalog(long record, TaiKhoan user) {
        String type = (String) records.get(record, user).get("record_type");
        return jdbc.queryForList("""
                SELECT ma_can_lam_sang AS code, ten AS name, nhom AS group_name FROM danhmuccanlamsang
                WHERE dang_su_dung AND pham_vi IN ('CA_HAI', ?) ORDER BY nhom NULLS LAST, ten
                """, type);
    }

    @Transactional
    public Map<String, Object> requestLab(long record, TaiKhoan user, Map<String, Object> body) {
        Map<String, Object> row = records.writable(record, user);
        Object raw = body.get("test_items") != null ? body.get("test_items") : body.get("items");
        if (!(raw instanceof List<?> items) || items.isEmpty()) throw new MaydayApiException("1002", "Phiếu chỉ định cần ít nhất một mục");
        List<String> codes = new ArrayList<>();
        for (Object item : items) {
            Object key = item instanceof Map<?, ?> line ? (line.get("test_code") != null ? line.get("test_code") : line.get("test_name")) : item;
            String name = text(key, 200, true, "test_name");
            codes.add(jdbc.query("""
                    SELECT ma_can_lam_sang FROM danhmuccanlamsang WHERE ma_can_lam_sang=upper(?) OR lower(ten)=lower(?) LIMIT 1
                    """, (rs, n) -> rs.getString(1), name, name).stream().findFirst()
                    .orElseThrow(() -> new MaydayApiException("1004", "Không có mục cận lâm sàng " + name + " trong danh mục")));
        }
        Long id = jdbc.queryForObject("SELECT fn_tao_chi_dinh_can_lam_sang(?, ?, ?, 'THUONG', NULL, ?)", Long.class,
                row.get("visit_id"), user.getNguoi().getMaNguoi(), codes.toArray(String[]::new),
                text(body.get("notes"), 2000, false, "notes"));
        return Map.of("request_id", id, "visit_id", row.get("visit_id"));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> labRequests(long record, TaiKhoan user) {
        records.get(record, user);
        List<Map<String, Object>> requests = jdbc.queryForList("""
                SELECT c.ma_chi_dinh AS id, c.ma_phien_kham AS visit_id, c.ghi_chu AS notes, c.trang_thai AS status,
                       c.thoi_diem_chi_dinh AS created_at
                FROM chidinhcanlamsang c JOIN phienkham v ON v.ma_phien_kham=c.ma_phien_kham
                WHERE v.ma_ho_so=? ORDER BY c.ma_chi_dinh DESC
                """, record);
        for (Map<String, Object> request : requests) {
            request.put("test_items", jdbc.queryForList("""
                    SELECT i.ma_chi_tiet AS id, i.ma_can_lam_sang AS code, d.ten AS test_name, i.trang_thai AS status,
                           i.ma_ket_qua_can_lam_sang AS result_id
                    FROM chitietchidinhcanlamsang i JOIN danhmuccanlamsang d ON d.ma_can_lam_sang=i.ma_can_lam_sang
                    WHERE i.ma_chi_dinh=? ORDER BY i.ma_chi_tiet
                    """, request.get("id")));
        }
        return requests;
    }

    // ---------- kết quả ----------

    /** Ghi phiếu kết quả cho hồ sơ CAP/MAN; request_id là mục chỉ định (ma_chi_tiet) được trả kết quả. */
    @Transactional
    public Map<String, Object> addResult(long record, TaiKhoan user, Map<String, Object> body) {
        Map<String, Object> row = records.writable(record, user);
        String type = (String) row.get("loai_benh_an");
        if (!"CAP".equals(type) && !"MAN".equals(type)) {
            throw new MaydayApiException("1010", "Kết quả cận lâm sàng chỉ ghi cho bệnh án mề đay cấp hoặc mạn");
        }
        Long item = body.get("request_id") == null ? null : ((Number) body.get("request_id")).longValue();
        Long visit = ((Number) row.get("visit_id")).longValue();
        String code = null;
        Long request = null;
        if (item != null) {
            List<Map<String, Object>> found = jdbc.queryForList("""
                    SELECT i.ma_chi_dinh, i.ma_can_lam_sang, c.ma_phien_kham FROM chitietchidinhcanlamsang i
                    JOIN chidinhcanlamsang c ON c.ma_chi_dinh=i.ma_chi_dinh JOIN phienkham v ON v.ma_phien_kham=c.ma_phien_kham
                    WHERE i.ma_chi_tiet=? AND v.ma_ho_so=? AND i.trang_thai='CHO_KET_QUA'
                    """, item, record);
            if (found.isEmpty()) throw new MaydayApiException("9992", "Không tìm thấy mục chỉ định đang chờ kết quả");
            request = ((Number) found.get(0).get("ma_chi_dinh")).longValue();
            code = (String) found.get(0).get("ma_can_lam_sang");
            visit = ((Number) found.get(0).get("ma_phien_kham")).longValue();
        }
        Long id = jdbc.queryForObject("""
                INSERT INTO ketquacanlamsang (ma_phien_kham, loai_ket_qua_can_lam_sang, wbc, crp, ige_toan_phan,
                    can_lam_sang_khac_ghi_chu, xet_nghiem_khac, thoi_diem_thuc_hien)
                VALUES (?,?,?,?,?,?,?,COALESCE(?, now())) RETURNING ma_ket_qua_can_lam_sang
                """, Long.class, visit, type, number(body.get("wbc")), number(body.get("crp")), number(body.get("ige")),
                text(body.get("notes"), 2000, false, "notes"), text(body.get("other_tests"), 2000, false, "other_tests"),
                time(body.get("performed_at")));
        jdbc.update("CAP".equals(type) ? "INSERT INTO ketquacanlamsangcap (ma_ket_qua_can_lam_sang) VALUES (?)"
                : "INSERT INTO ketquacanlamsangman (ma_ket_qua_can_lam_sang) VALUES (?)", id);
        if (request != null) {
            jdbc.queryForObject("SELECT fn_ghi_ket_qua_chi_dinh(?, ?, ?)", Integer.class, request, id, new String[]{code});
        }
        notifications.recordEvent(((Number) row.get("ma_benh_nhan")).longValue(), record, "Đã có kết quả cận lâm sàng cho BA-" + record);
        return Map.of("result_id", id, "visit_id", visit);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> results(long record, TaiKhoan user) {
        records.get(record, user);
        return results(record);
    }

    private List<Map<String, Object>> results(long record) {
        return jdbc.queryForList("""
                SELECT k.ma_ket_qua_can_lam_sang AS id, k.ma_phien_kham AS visit_id, k.thoi_diem_thuc_hien AS performed_at,
                       k.wbc, k.crp, k.ige_toan_phan AS ige, k.xet_nghiem_khac AS other_tests, k.can_lam_sang_khac_ghi_chu AS notes,
                       (SELECT string_agg(d.ten, ', ') FROM chitietchidinhcanlamsang i JOIN danhmuccanlamsang d
                          ON d.ma_can_lam_sang=i.ma_can_lam_sang WHERE i.ma_ket_qua_can_lam_sang=k.ma_ket_qua_can_lam_sang) AS tests
                FROM ketquacanlamsang k JOIN phienkham v ON v.ma_phien_kham=k.ma_phien_kham
                WHERE v.ma_ho_so=? ORDER BY k.ma_ket_qua_can_lam_sang DESC
                """, record);
    }

    private static BigDecimal number(Object value) {
        if (value == null || String.valueOf(value).isBlank()) return null;
        try {
            BigDecimal number = new BigDecimal(String.valueOf(value));
            if (number.signum() < 0) throw new MaydayApiException("1004", "Chỉ số không được âm");
            return number;
        } catch (NumberFormatException e) {
            throw new MaydayApiException("1003", "Chỉ số phải là số");
        }
    }

    private static OffsetDateTime time(Object value) {
        if (value == null || String.valueOf(value).isBlank()) return null;
        String text = String.valueOf(value);
        try {
            return text.length() == 10 ? java.time.LocalDate.parse(text).atStartOfDay().atOffset(OffsetDateTime.now().getOffset())
                    : OffsetDateTime.parse(text);
        } catch (Exception e) {
            throw new MaydayApiException("1004", "Thời điểm thực hiện không hợp lệ");
        }
    }

    private static String text(Object value, int max, boolean required, String field) {
        if (value == null || String.valueOf(value).isBlank()) {
            if (required) throw new MaydayApiException("1002", "Thiếu " + field);
            return null;
        }
        if (!(value instanceof String text)) throw new MaydayApiException("1003", field + " phải là chuỗi");
        String clean = text.strip();
        if (clean.length() > max) throw new MaydayApiException("1004", field + " quá dài");
        return clean;
    }
}
