package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.HoSoBenhAn;
import com.cnw.medical_system.entity.TaiKhoan;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class WorkspaceClinicalService {
    private final JdbcTemplate jdbc;
    private final MaydayRecordService records;
    private final WorkspaceNotificationService notifications;

    @Transactional(readOnly = true)
    public Map<String, Object> read(long id, TaiKhoan actor) {
        records.get(id, actor);
        var visits = jdbc.queryForList("""
                SELECT v.ma_phien_kham AS id, v.ma_bac_si AS doctor_id, v.lan_kham_thu AS number, v.ngay_kham AS visit_date,
                       n.ho_ten AS doctor_name, v.tom_tat_buoi_kham AS summary, v.dan_do AS instructions
                FROM phienkham v JOIN nguoi n ON n.ma_nguoi=v.ma_bac_si WHERE v.ma_ho_so=?
                ORDER BY v.lan_kham_thu DESC
                """, id);
        if (visits.isEmpty()) {
            visits = jdbc.queryForList("""
                    SELECT r.ma_ho_so AS id, r.ma_bac_si AS doctor_id, 1 AS number, CAST(r.thoi_diem_tiep_nhan AS DATE) AS visit_date,
                           n.ho_ten AS doctor_name, r.ghi_chu AS summary, r.huong_xu_tri AS instructions
                    FROM hosobenhan r JOIN nguoi n ON n.ma_nguoi=r.ma_bac_si
                    WHERE r.ma_ho_so=? AND r.thoi_diem_tiep_nhan IS NOT NULL
                    """, id);
        }
        var prescriptions = new LinkedHashMap<Long, Map<String, Object>>();
        for (var row : jdbc.queryForList("""
                SELECT d.ma_don_thuoc AS id, d.ngay_ke_don AS date, d.ghi_chu_dieu_tri AS notes,
                       d.ma_phien_kham AS visit_id,
                       c.ma_chi_tiet_don_thuoc AS item_id, coalesce(t.ten_thuoc,c.ten_thuoc_bo_sung,c.ma_thuoc) AS medicine,
                       c.lieu_dung AS dosage, c.tan_suat AS frequency, c.thoi_gian_dung AS duration
                FROM donthuoc d LEFT JOIN chitietdonthuoc c ON c.ma_don_thuoc=d.ma_don_thuoc
                LEFT JOIN thuoc t ON t.ma_thuoc=c.ma_thuoc
                WHERE d.ma_ho_so=? ORDER BY d.ngay_ke_don DESC, id DESC, item_id
                """, id)) {
            long orderId = ((Number) row.get("id")).longValue();
            var order = prescriptions.computeIfAbsent(orderId, unused -> {
                var item = new LinkedHashMap<String, Object>();
                for (String key : List.of("id", "date", "notes", "visit_id")) item.put(key, row.get(key));
                item.put("items", new java.util.ArrayList<Map<String, Object>>());
                return item;
            });
            if (row.get("item_id") != null) {
                @SuppressWarnings("unchecked")
                var items = (List<Map<String, Object>>) order.get("items");
                var item = new LinkedHashMap<String, Object>();
                for (String key : List.of("item_id", "medicine", "dosage", "frequency", "duration")) item.put(key, row.get(key));
                items.add(item);
            }
        }
        var labs = jdbc.queryForList("""
                SELECT k.ma_ket_qua_can_lam_sang AS id, k.ma_phien_kham AS visit_id,
                       k.wbc, k.crp, k.ige_toan_phan AS ige, k.xet_nghiem_khac AS other_tests,
                       k.can_lam_sang_khac_ghi_chu AS notes, k.thoi_diem_thuc_hien AS performed_at
                FROM ketquacanlamsang k JOIN phienkham v ON v.ma_phien_kham=k.ma_phien_kham
                WHERE v.ma_ho_so=? ORDER BY k.thoi_diem_thuc_hien DESC NULLS LAST, id DESC
                """, id);
        return Map.of("visits", visits, "prescriptions", prescriptions.values(), "labs", labs);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> labRequests(long id, TaiKhoan actor) {
        records.get(id, actor);
        var groups = new LinkedHashMap<Long, Map<String, Object>>();
        for (var row : jdbc.queryForList("""
                SELECT id, coalesce(group_id, id) AS request_id, test_name, notes, result_id, created_at
                FROM drmayday_lab_requests WHERE record_id = ? ORDER BY request_id DESC, id
                """, id)) {
            long requestId = ((Number) row.get("request_id")).longValue();
            var group = groups.computeIfAbsent(requestId, key -> {
                var request = new LinkedHashMap<>(row);
                request.put("test_items", new java.util.ArrayList<Map<String, Object>>());
                return request;
            });
            @SuppressWarnings("unchecked")
            var lines = (List<Map<String, Object>>) group.get("test_items");
            var item = new LinkedHashMap<String, Object>();
            for (String key : List.of("id", "test_name", "result_id")) item.put(key, row.get(key));
            lines.add(item);
        }
        return List.copyOf(groups.values());
    }

    @Transactional
    public Map<String, Long> requestLab(long id, TaiKhoan actor, Map<String, Object> body) {
        var record = records.assignedOpenRecord(id, actor);
        Object raw = body.getOrDefault("test_items", List.of(body));
        if (!(raw instanceof List<?> entries) || entries.isEmpty() || entries.size() > 30) {
            throw invalid("Phiếu chỉ định cần từ 1 đến 30 hạng mục");
        }
        String notes = text(body, "notes", 1000, false);
        var names = new java.util.HashSet<String>();
        Long requestId = null;
        for (Object entry : entries) {
            if (!(entry instanceof Map<?, ?> item)) throw invalid("Hạng mục xét nghiệm không hợp lệ");
            String name = text(item, "test_name", 150, true);
            if (!names.add(name.toLowerCase(java.util.Locale.ROOT))) throw invalid("Tên hạng mục bị trùng");
            long itemId = jdbc.queryForObject("""
                    INSERT INTO drmayday_lab_requests (record_id, requested_by, test_name, notes, group_id)
                    VALUES (?, ?, ?, ?, ?) RETURNING id
                    """, Long.class, id, actor.getNguoi().getMaNguoi(), name, requestId == null ? notes : null, requestId);
            if (requestId == null) requestId = itemId;
        }
        notifications.recordEvent(record.getBenhNhan().getMaBenhNhan(), id, "Có chỉ định xét nghiệm mới");
        return Map.of("id", requestId);
    }

    @Transactional
    public Map<String, Long> prescribe(long id, TaiKhoan actor, Map<String, Object> body) {
        var record = records.assignedOpenRecord(id, actor);
        if (!(body.get("items") instanceof List<?> items) || items.isEmpty() || items.size() > 30) {
            throw invalid("Đơn thuốc cần từ 1 đến 30 dòng");
        }
        long visitId = currentVisit(record);
        long orderId = jdbc.queryForObject("""
                INSERT INTO donthuoc (ma_ho_so, ma_phien_kham, ngay_ke_don, ghi_chu_dieu_tri)
                VALUES (?, ?, ?, ?) RETURNING ma_don_thuoc
                """, Long.class, id, visitId, today(), text(body, "notes", 5000, false));
        for (Object item : items) {
            if (!(item instanceof Map<?, ?> line)) throw invalid("Dòng thuốc không hợp lệ");
            jdbc.update("""
                    INSERT INTO chitietdonthuoc (ma_don_thuoc, ten_thuoc_bo_sung, lieu_dung, tan_suat, thoi_gian_dung)
                    VALUES (?, ?, ?, ?, ?)
                    """, orderId, text(line, "medicine", 255, true), text(line, "dosage", 100, true),
                    text(line, "frequency", 100, false), text(line, "duration", 100, true));
        }
        return Map.of("id", orderId);
    }

    @Transactional
    public Map<String, Long> addLab(long id, TaiKhoan actor, Map<String, Object> body) {
        var record = records.assignedOpenRecord(id, actor);
        var wbc = number(body.get("wbc"));
        var crp = number(body.get("crp"));
        var ige = number(body.get("ige"));
        var tests = text(body, "other_tests", 5000, false);
        var notes = text(body, "notes", 5000, false);
        if (wbc == null && crp == null && ige == null && tests == null && notes == null) {
            throw invalid("Nhập ít nhất một kết quả xét nghiệm");
        }
        long visitId = currentVisit(record);
        long labId = jdbc.queryForObject("""
                INSERT INTO ketquacanlamsang (ma_phien_kham, loai_ket_qua_can_lam_sang, wbc, crp, ige_toan_phan,
                    xet_nghiem_khac, can_lam_sang_khac_ghi_chu, thoi_diem_thuc_hien)
                VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) RETURNING ma_ket_qua_can_lam_sang
                """, Long.class, visitId, record.getLoaiBenhAn(), wbc, crp, ige, tests, notes);
        jdbc.update("CAP".equals(record.getLoaiBenhAn())
                ? "INSERT INTO ketquacanlamsangcap (ma_ket_qua_can_lam_sang) VALUES (?)"
                : "INSERT INTO ketquacanlamsangman (ma_ket_qua_can_lam_sang) VALUES (?)", labId);
        Object linkedRequest = body.get("request_id");
        if (linkedRequest != null) {
            if (!(linkedRequest instanceof Number request) || request.longValue() <= 0) {
                throw invalid("Mã chỉ định không hợp lệ");
            }
            int updated = jdbc.update("""
                    UPDATE drmayday_lab_requests SET result_id = ?
                    WHERE id = ? AND record_id = ? AND result_id IS NULL
                    """, labId, request.longValue(), id);
            if (updated != 1) throw invalid("Chỉ định không thuộc bệnh án hoặc đã có kết quả");
        }
        notifications.recordEvent(record.getBenhNhan().getMaBenhNhan(), id, "Có kết quả xét nghiệm mới");
        return Map.of("id", labId);
    }

    private long currentVisit(HoSoBenhAn record) {
        var last = jdbc.queryForList("""
                SELECT ma_phien_kham AS id, ma_bac_si AS doctor_id, lan_kham_thu AS number
                FROM phienkham WHERE ma_ho_so=? ORDER BY lan_kham_thu DESC LIMIT 1
                """, record.getMaHoSo());
        long doctorId = record.getBacSi().getMaNguoi();
        if (!last.isEmpty() && ((Number) last.getFirst().get("doctor_id")).longValue() == doctorId) {
            return ((Number) last.getFirst().get("id")).longValue();
        }
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM nhanvien WHERE ma_nhan_vien=?)", Boolean.class, doctorId))) {
            throw invalid("Bác sĩ cần được gán chi nhánh trước khi lưu dữ liệu phiên khám");
        }
        int number = last.isEmpty() ? 1 : ((Number) last.getFirst().get("number")).intValue() + 1;
        LocalDate date = number == 1 && record.getThoiDiemTiepNhan() != null
                ? record.getThoiDiemTiepNhan().toLocalDate() : today();
        long visitId = jdbc.queryForObject("""
                INSERT INTO phienkham (ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu, tom_tat_buoi_kham, dan_do)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ma_phien_kham
                """, Long.class, record.getMaHoSo(), doctorId, record.getLoaiBenhAn(), date, number,
                record.getGhiChu(), record.getHuongXuTri());
        jdbc.update("CAP".equals(record.getLoaiBenhAn())
                ? "INSERT INTO phienkhamcap (ma_phien_kham) VALUES (?)"
                : "INSERT INTO phienkhamman (ma_phien_kham) VALUES (?)", visitId);
        return visitId;
    }

    private LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")); }

    private String text(Map<?, ?> body, String key, int max, boolean required) {
        Object value = body.get(key);
        if (value == null && !required) return null;
        if (!(value instanceof String text) || text.length() > max || required && text.isBlank()) {
            throw invalid("Thông tin " + key + " không hợp lệ");
        }
        return text.isBlank() ? null : text.strip();
    }

    private BigDecimal number(Object value) {
        if (value == null) return null;
        if (!(value instanceof Number n)) throw invalid("Chỉ số xét nghiệm phải là số");
        var decimal = new BigDecimal(n.toString()).stripTrailingZeros();
        if (decimal.signum() < 0 || decimal.scale() > 4 || decimal.precision() - decimal.scale() > 8) {
            throw invalid("Chỉ số xét nghiệm không hợp lệ");
        }
        return decimal;
    }

    private MaydayApiException invalid(String message) { return new MaydayApiException("1004", message); }
}
