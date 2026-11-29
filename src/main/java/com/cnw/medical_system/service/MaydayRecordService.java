package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.HoSoBenhAn;
import com.cnw.medical_system.exception.ApiContractException;
import org.springframework.http.HttpStatus;
import com.cnw.medical_system.repository.BenhNhanRepository;
import com.cnw.medical_system.repository.NguoiRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import com.cnw.medical_system.entity.TaiKhoan;
import com.cnw.medical_system.repository.HoSoBenhAnRepository;
import com.cnw.medical_system.repository.KetQuaSangLocRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class MaydayRecordService {
    private static final Set<String> STATES = Set.of("draft", "pending", "in_progress", "completed", "cancelled");
    private final HoSoBenhAnRepository records;
    private final BenhNhanRepository patients;
    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    private final MaydayAnswerService answers;
    private final MasterDataStore catalog;
    private final NguoiRepository people;
    private final WorkspaceNotificationService notifications;
    private final KetQuaSangLocRepository screenings;

    @Transactional
    public Map<String, Object> create(TaiKhoan actor, Map<String, Object> body) {
        Object suppliedTemplate = body.get("template_id");
        if (suppliedTemplate == null) throw error("1002", "Thiếu template_id");
        if (!(suppliedTemplate instanceof String templateId)) throw error("1003", "template_id sai kiểu dữ liệu");
        if (!templateId.matches("[a-zA-Z0-9_-]{1,50}")) throw error("1004", "template_id không hợp lệ");
        if (auth.isAdmin(actor)) throw denied();

        boolean staff = auth.isStaff(actor);
        long patientId = actor.getNguoi().getMaNguoi();
        Object requestedPatient = body.get("patient_id");
        if (requestedPatient != null && !(requestedPatient instanceof Byte || requestedPatient instanceof Short
                || requestedPatient instanceof Integer || requestedPatient instanceof Long)) {
            throw error("1003", "patient_id sai kiểu dữ liệu");
        }
        if (staff) {
            if (requestedPatient == null) throw error("1002", "Thiếu patient_id");
            patientId = ((Number) requestedPatient).longValue();
            if (patientId <= 0) throw error("1004", "patient_id không hợp lệ");
        }
        var patient = patients.findById(patientId).orElse(null);
        if (hasStaffAccount(patientId)) throw error("1004", "Tài khoản không phải là bệnh nhân");
        if (patient == null) {
            throw people.existsById(patientId) ? error("1004", "Tài khoản không phải là bệnh nhân")
                    : error("9992", "Không tìm thấy bệnh nhân");
        }
        JsonNode template = catalog.find("templates", templateId);
        if (template == null || Set.of("0", "false").contains(template.path("is_active").asText())) {
            throw error("9992", "Không tìm thấy biểu mẫu đang hoạt động");
        }

        var screening = java.util.Optional.<com.cnw.medical_system.entity.KetQuaSangLoc>empty();
        if (body.get("classify_id") != null) {
            if (!(body.get("classify_id") instanceof Integer || body.get("classify_id") instanceof Long)) {
                throw error("1003", "classify_id phải là số nguyên");
            }
            long screeningId = ((Number) body.get("classify_id")).longValue();
            long owner = patientId;
            screening = screenings.findById(screeningId)
                    .filter(value -> value.getBenhNhan() != null
                            && value.getBenhNhan().getMaBenhNhan().equals(owner));
            if (screening.isEmpty()) throw error("9992", "Không tìm thấy sàng lọc của bệnh nhân này");
        }

        String complaint = optionalText(body.get("chief_complaint"), "Mô tả triệu chứng");
        boolean doctor = auth.isDoctor(actor);
        boolean acute = "CAP".equals(template.path("record_type").asText());
        HoSoBenhAn record = records.saveAndFlush(HoSoBenhAn.builder()
                .benhNhan(patient)
                .bacSi(doctor ? actor.getNguoi() : null)
                .maNguoiTao(actor.getNguoi().getMaNguoi())
                .loaiBenhAn(acute ? "CAP" : "MAN")
                .maBieuMau(templateId)
                .ketQuaSangLoc(screening.orElse(null))
                .lyDoKham(complaint)
                .thoiDiemTiepNhan(doctor ? LocalDateTime.now() : null)
                .trangThai(doctor ? "in_progress" : "pending")
                .build());
        jdbc.update(acute ? "INSERT INTO benhanmaydaycap (ma_ho_so) VALUES (?)"
                : "INSERT INTO benhanmaydayman (ma_ho_so) VALUES (?)", record.getMaHoSo());
        if (body.containsKey("answers")) answers.saveAnswers(record.getMaHoSo(), actor, body);
        if (doctor) notifications.recordEvent(patientId, record.getMaHoSo(), "Bệnh án đã được tiếp nhận");
        return canRead(record, actor) ? recordData(record) : queueData(record);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(Long id, TaiKhoan actor) {
        HoSoBenhAn record = records.findById(id)
                .orElseThrow(() -> new MaydayApiException("9992", "Không tìm thấy hồ sơ bệnh án"));
        verifyAccess(record, actor);
        return recordData(record);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> queueDetail(Long id, TaiKhoan actor) {
        var record = records.findById(id).filter(row -> !row.isDuLieuKiemThu()).orElseThrow(this::missing);
        if (canRead(record, actor)) return recordData(record);
        if (auth.isAdmin(actor) || (auth.isStaff(actor) && unassigned(record))) return queueData(record);
        throw denied();
    }

    @Transactional(readOnly = true)
    public boolean canRead(Long id, TaiKhoan actor) {
        return records.findById(id).filter(row -> !row.isDuLieuKiemThu() && canRead(row, actor)).isPresent();
    }

    private boolean unassigned(HoSoBenhAn record) {
        return record.getBacSi() == null && "pending".equals(record.getTrangThai());
    }

    private Map<String, Object> queueData(HoSoBenhAn record) {
        var data = recordData(record);
        for (String field : List.of("chief_complaint", "examination", "diagnosis", "instructions", "follow_up_date", "template_id")) {
            data.remove(field);
        }
        data.put("clinical_access", false);
        return data;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> summary(Long id, TaiKhoan actor) {
        var record = records.findById(id).orElseThrow(this::missing);
        verifyAccess(record, actor);
        var result = recordData(record);
        result.remove("instructions");
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(TaiKhoan actor, int page, int limit, String status, Long patientId,
            String type, String keyword) {
        if (!auth.isStaff(actor)) throw denied();
        var statuses = status == null ? List.<String>of() : List.of(status.split(",", -1));
        var types = type == null ? List.<String>of() : List.of(type.split(",", -1));
        if (page < 1 || limit < 1 || limit > 100 || (patientId != null && patientId < 1)
                || !STATES.containsAll(statuses)
                || !Set.of("CAP", "MAN").containsAll(types)
                || (keyword != null && keyword.length() > 100)) {
            throw error("1004", "Tham số bộ lọc không hợp lệ");
        }
        String search = keyword == null ? "" : keyword.strip().toLowerCase(java.util.Locale.ROOT);
        String quoted = "%" + search.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        Long recordNumber = search.matches("(?:ba-)?[0-9]{1,18}")
                ? Long.valueOf(search.replaceFirst("^ba-", "")) : null;
        Specification<HoSoBenhAn> filters = (root, query, builder) -> {
            var patient = root.get("benhNhan");
            var keywordMatch = builder.conjunction();
            if (recordNumber != null) {
                keywordMatch = builder.equal(root.get("maHoSo"), recordNumber);
            } else if (!search.isEmpty()) {
                keywordMatch = builder.like(builder.lower(patient.get("nguoi").get("hoTen")), quoted, '!');
            }
            var doctor = root.join("bacSi", jakarta.persistence.criteria.JoinType.LEFT).get("maNguoi");
            var queue = builder.and(builder.isNull(doctor), builder.equal(root.get("trangThai"), "pending"));
            var scope = auth.isAdmin(actor) ? builder.conjunction() : auth.isDoctor(actor)
                    ? builder.or(queue, builder.equal(doctor, actor.getNguoi().getMaNguoi())) : queue;
            return builder.and(scope, builder.isFalse(root.get("duLieuKiemThu")),
                    statuses.isEmpty() ? builder.conjunction() : root.get("trangThai").in(statuses),
                    types.isEmpty() ? builder.conjunction() : root.get("loaiBenhAn").in(types),
                    patientId == null ? builder.conjunction() : builder.equal(patient.get("maBenhNhan"), patientId),
                    keywordMatch);
        };
        var result = records.findAll(filters, PageRequest.of(page - 1, limit,
                Sort.by(Sort.Direction.DESC, "thoiDiemTao", "maHoSo")));
        return Map.of("items", result.getContent().stream().map(row -> canRead(row, actor) ? recordData(row) : queueData(row)).toList(),
                "total", result.getTotalElements(), "total_records", result.getTotalElements(), "page", page, "limit", limit);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> history(Long patientId, TaiKhoan actor) {
        if (!patients.existsById(patientId) || hasStaffAccount(patientId)) throw error("9992", "Không tìm thấy bệnh nhân");
        if (!auth.isStaff(actor) && !actor.getNguoi().getMaNguoi().equals(patientId)) throw denied();
        return records.findByBenhNhan_MaBenhNhanAndDuLieuKiemThuFalseOrderByThoiDiemTaoDesc(patientId)
                .stream().filter(row -> canRead(row, actor)).map(this::recordData).toList();
    }

    @Transactional
    public Map<String, Object> accept(Long id, TaiKhoan doctor) {
        if (!auth.isDoctor(doctor)) throw denied();
        var record = records.findForUpdate(id).filter(row -> !row.isDuLieuKiemThu()).orElseThrow(this::missing);
        if (!unassigned(record)) {
            throw error(closed(record) ? "1004" : "1010", "Hồ sơ không thể tiếp nhận");
        }
        record.setBacSi(doctor.getNguoi());
        record.setTrangThai("in_progress");
        record.setThoiDiemTiepNhan(LocalDateTime.now());
        notifications.recordEvent(record.getBenhNhan().getMaBenhNhan(), id, "Bệnh án đã được tiếp nhận");
        return recordData(record);
    }

    @Transactional
    public Map<String, Object> finish(Long id, String status, Object instructions, TaiKhoan actor) {
        if (!auth.isDoctor(actor)) throw denied();
        if (!Set.of("completed", "cancelled").contains(status)) throw error("1004", "status không hợp lệ");
        if (instructions != null && !(instructions instanceof String)) throw error("1003", "instructions sai kiểu dữ liệu");
        if (instructions instanceof String text && (text.length() > 5000 || text.matches("(?s).*<[^>]+>.*"))) {
            throw error("1004", "instructions không hợp lệ");
        }
        var record = records.findForUpdate(id).filter(row -> !row.isDuLieuKiemThu()).orElseThrow(this::missing);
        if (closed(record)) throw error("1010", "Hồ sơ đã đóng");
        if (!"in_progress".equals(record.getTrangThai())) throw error("1004", "Hồ sơ chưa được tiếp nhận");
        if (!assigned(record, actor)) throw denied();
        record.setTrangThai(status);
        record.setHuongXuTri((String) instructions);
        var visit = latestVisit(id);
        if (visit != null && visit.doctorId().equals(actor.getNguoi().getMaNguoi())) {
            jdbc.update("UPDATE phienkham SET dan_do=? WHERE ma_phien_kham=?", instructions, visit.id());
        }
        record.setThoiDiemHoanThanh("completed".equals(status) ? LocalDateTime.now() : null);
        notifications.recordEvent(record.getBenhNhan().getMaBenhNhan(), id,
                "completed".equals(status) ? "Bệnh án đã hoàn tất" : "Bệnh án đã được hủy");
        return recordData(record);
    }

    @Transactional
    public Map<String, Object> cancel(Long id, String status, TaiKhoan actor) {
        if (!"cancelled".equals(status)) throw error("1004", "status chỉ có thể là cancelled");
        var record = records.findForUpdate(id).filter(row -> !row.isDuLieuKiemThu()).orElseThrow(this::missing);
        if (closed(record)) throw error("1010", "Hồ sơ đã đóng");
        if (!auth.isAdmin(actor)) {
            if (auth.isDoctor(actor)) {
                if (!assigned(record, actor)) throw denied();
            } else {
                verifyAccess(record, actor);
                if (auth.isStaff(actor)) throw denied();
                if ("in_progress".equals(record.getTrangThai())) throw error("1004", "Hồ sơ đang được điều trị");
            }
        }
        record.setTrangThai("cancelled");
        record.setThoiDiemHoanThanh(null);
        notifications.recordEvent(record.getBenhNhan().getMaBenhNhan(), id, "Bệnh án đã được hủy");
        return canRead(record, actor) ? recordData(record) : queueData(record);
    }

    @Transactional
    public void delete(Long id, TaiKhoan actor) {
        HoSoBenhAn record = records.findById(id)
                .orElseThrow(() -> new MaydayApiException("9992", "Không tìm thấy hồ sơ bệnh án"));
        if (!auth.isAdmin(actor)) throw denied();

        jdbc.update("DELETE FROM mayday_answer_images WHERE answer_id IN (SELECT answer_id FROM mayday_medical_record_answers WHERE medical_record_id = ?)", id);
        jdbc.update("DELETE FROM mayday_medical_record_answers WHERE medical_record_id = ?", id);
        jdbc.update("DELETE FROM nhatkyuashangngay WHERE ma_ho_so_man = ?", id);
        jdbc.update("DELETE FROM anhchuptonthuong WHERE ma_dot_ton_thuong_da IN (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_ho_so_man = ?)", id);
        jdbc.update("DELETE FROM anhchuptonthuong WHERE ma_vi_tri_ton_thuong IN (SELECT v.ma_vi_tri_ton_thuong FROM vitritonthuong v JOIN dottonthuongda e ON e.ma_dot_ton_thuong_da = v.ma_dot_ton_thuong_da WHERE e.ma_ho_so_man = ?)", id);
        jdbc.update("DELETE FROM vitritonthuong WHERE ma_dot_ton_thuong_da IN (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_ho_so_man = ?)", id);
        jdbc.update("DELETE FROM dottonthuongda WHERE ma_ho_so_man = ?", id);
        jdbc.update("DELETE FROM tepdinhkem WHERE ma_ho_so = ?", id);
        jdbc.update("CAP".equals(record.getLoaiBenhAn()) ? "DELETE FROM benhanmaydaycap WHERE ma_ho_so = ?"
                : "DELETE FROM benhanmaydayman WHERE ma_ho_so = ?", id);
        records.delete(record);
    }

    @Transactional
    public Map<String, Object> saveExamination(Long id, TaiKhoan actor, Map<String, Object> values) {
        return saveVisit(id, actor, values, false, false);
    }

    @Transactional
    public Map<String, Object> startFollowUp(Long id, TaiKhoan actor, Map<String, Object> values) {
        return saveVisit(id, actor, values, true, false);
    }

    @Transactional
    public Map<String, Object> completeConsultation(Long id, TaiKhoan actor, Map<String, Object> values) {
        return saveVisit(id, actor, values, false, true);
    }

    private record Visit(Long id, Long doctorId, int number, LocalDate date, String summary) {}

    private Map<String, Object> saveVisit(Long id, TaiKhoan actor, Map<String, Object> values, boolean followUp, boolean complete) {
        var record = assignedOpenRecord(id, actor);
        var latest = latestVisit(id);
        long doctorId = actor.getNguoi().getMaNguoi();
        boolean ownsLatest = latest != null && latest.doctorId().equals(doctorId);

        assertExpectedVisit(values, ownsLatest ? latest.id() : null);
        if (followUp) {
            if (ownsLatest ? latest.summary() == null || latest.summary().isBlank() : record.getGhiChu() == null) {
                throw error("1004", "Lưu nội dung phiên hiện tại trước khi ghi phiên tái khám");
            }
            if (latest == null) latest = insertVisit(record, 1, visitDate(record, 1));
            record.setLyDoKham(null);
            record.setGhiChu(null);
            record.setChanDoanXacDinh(null);
            record.setHuongXuTri(null);
            record.setNgayHenTaiKham(null);
        }
        if (values.containsKey("chief_complaint")) record.setLyDoKham(optionalText(values.get("chief_complaint"), "Mô tả triệu chứng"));
        if (values.containsKey("examination")) record.setGhiChu(optionalText(values.get("examination"), "Khám lâm sàng"));
        if (values.containsKey("diagnosis")) record.setChanDoanXacDinh(optionalText(values.get("diagnosis"), "Chẩn đoán"));
        if (values.containsKey("instructions")) record.setHuongXuTri(optionalText(values.get("instructions"), "Dặn dò"));
        if (values.containsKey("follow_up_date")) {
            String nextDate = optionalText(values.get("follow_up_date"), "Ngày hẹn tái khám");
            try {
                record.setNgayHenTaiKham(nextDate == null ? null : LocalDate.parse(nextDate));
            } catch (DateTimeParseException e) {
                throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Ngày hẹn tái khám không hợp lệ");
            }
        }
        if ((followUp || complete) && record.getGhiChu() == null) {
            throw error("1004", "Cần ghi nội dung khám lâm sàng");
        }

        Visit current = ownsLatest ? latest : null;
        boolean updateNotes = values.keySet().stream().anyMatch(Set.of("chief_complaint", "examination",
                "diagnosis", "instructions", "follow_up_date")::contains);
        if (followUp || complete || updateNotes && (current != null || record.getGhiChu() != null
                || record.getChanDoanXacDinh() != null || record.getHuongXuTri() != null || record.getNgayHenTaiKham() != null)) {
            if (current == null || followUp) {
                int number = latest == null ? 1 : latest.number() + 1;
                current = insertVisit(record, number, visitDate(record, number));
            }
            LocalDate nextDate = record.getNgayHenTaiKham();
            if (nextDate != null && nextDate.isBefore(current.date())) {
                throw error("1004", "Ngày hẹn tái khám phải từ ngày khám trở đi");
            }
            jdbc.update("""
                    UPDATE phienkham SET ly_do_kham=?, tom_tat_buoi_kham=?, chan_doan=?, dan_do=?, ngay_hen_tai_kham=?
                    WHERE ma_phien_kham=?
                    """, record.getLyDoKham(), record.getGhiChu(), record.getChanDoanXacDinh(), record.getHuongXuTri(),
                    nextDate, current.id());
        }
        if (complete) {
            record.setTrangThai("completed");
            record.setThoiDiemHoanThanh(LocalDateTime.now());
            notifications.recordEvent(record.getBenhNhan().getMaBenhNhan(), id, "Bệnh án đã hoàn tất");
        }
        var response = recordData(record);
        if (current != null) response.put("visit_id", current.id());
        return response;
    }

    long currentVisit(HoSoBenhAn record, Map<String, Object> values) {
        var latest = latestVisit(record.getMaHoSo());
        boolean ownsLatest = latest != null && latest.doctorId().equals(record.getBacSi().getMaNguoi());
        assertExpectedVisit(values, ownsLatest ? latest.id() : null);
        if (ownsLatest) return latest.id();
        int number = latest == null ? 1 : latest.number() + 1;
        return insertVisit(record, number, visitDate(record, number)).id();
    }

    private void assertExpectedVisit(Map<String, Object> values, Long actual) {
        if (!values.containsKey("visit_id")) return;
        Object expected = values.get("visit_id");
        boolean matches = expected == null ? actual == null : (expected instanceof Integer || expected instanceof Long)
                && java.util.Objects.equals(((Number) expected).longValue(), actual);
        if (!matches) {
            throw new ApiContractException(HttpStatus.CONFLICT, "1010", "Phiên khám hiện hành đã thay đổi. Tải lại bệnh án rồi thử lại.");
        }
    }

    private Visit latestVisit(long recordId) {
        return jdbc.query("""
                SELECT ma_phien_kham, ma_bac_si, lan_kham_thu, ngay_kham, tom_tat_buoi_kham
                FROM phienkham WHERE ma_ho_so=? ORDER BY lan_kham_thu DESC LIMIT 1
                """, (rs, row) -> new Visit(rs.getLong(1), rs.getLong(2), rs.getInt(3),
                rs.getObject(4, LocalDate.class), rs.getString(5)), recordId).stream().findFirst().orElse(null);
    }

    private LocalDate visitDate(HoSoBenhAn record, int number) {
        return number == 1 && record.getThoiDiemTiepNhan() != null
                ? record.getThoiDiemTiepNhan().toLocalDate() : LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"));
    }

    private Visit insertVisit(HoSoBenhAn record, int number, LocalDate date) {
        long doctorId = record.getBacSi().getMaNguoi();
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM nhanvien WHERE ma_nhan_vien=?)", Boolean.class, doctorId))) {
            throw error("1004", "Bác sĩ cần được quản trị viên gán chi nhánh trước khi lưu phiên khám");
        }
        var nextDate = record.getNgayHenTaiKham();
        long visitId = jdbc.queryForObject("""
                INSERT INTO phienkham (ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu,
                    ly_do_kham, tom_tat_buoi_kham, chan_doan, dan_do, ngay_hen_tai_kham)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ma_phien_kham
                """, Long.class, record.getMaHoSo(), doctorId, record.getLoaiBenhAn(), date, number,
                record.getLyDoKham(), record.getGhiChu(), record.getChanDoanXacDinh(), record.getHuongXuTri(),
                nextDate != null && !nextDate.isBefore(date) ? nextDate : null);
        jdbc.update("CAP".equals(record.getLoaiBenhAn())
                ? "INSERT INTO phienkhamcap (ma_phien_kham) VALUES (?)"
                : "INSERT INTO phienkhamman (ma_phien_kham) VALUES (?)", visitId);
        return new Visit(visitId, doctorId, number, date, record.getGhiChu());
    }

    HoSoBenhAn assignedOpenRecord(Long id, TaiKhoan actor) {
        var record = assignedRecord(id, actor);
        if (!"in_progress".equals(record.getTrangThai())) throw new ApiContractException(HttpStatus.CONFLICT, "1010", "Bệnh án hiện không thể chỉnh sửa");
        return record;
    }

    HoSoBenhAn assignedRecord(Long id, TaiKhoan actor) {
        if (!auth.isDoctor(actor)) throw denied();
        var record = records.findForUpdate(id).filter(row -> !row.isDuLieuKiemThu()).orElseThrow(this::missing);
        if (!assigned(record, actor)) throw denied();
        return record;
    }

    private String optionalText(Object value, String label) {
        if (value == null) return null;
        if (!(value instanceof String text)) throw error("1003", label + " phải là văn bản");
        if (text.length() > 5000) throw error("1004", label + " không được vượt quá 5.000 ký tự");
        return text.isBlank() ? null : text.strip();
    }

    private void verifyAccess(HoSoBenhAn record, TaiKhoan actor) {
        if (record.isDuLieuKiemThu()) throw missing();
        if (!canRead(record, actor)) throw denied();
    }

    private boolean canRead(HoSoBenhAn record, TaiKhoan actor) {
        return actor.getNguoi().getMaNguoi().equals(record.getBenhNhan().getMaBenhNhan())
                || (auth.isDoctor(actor) && assigned(record, actor));
    }

    private boolean assigned(HoSoBenhAn record, TaiKhoan actor) {
        return record.getBacSi() != null && record.getBacSi().getMaNguoi().equals(actor.getNguoi().getMaNguoi());
    }

    private boolean closed(HoSoBenhAn record) {
        return Set.of("completed", "cancelled", "done").contains(record.getTrangThai());
    }

    private Map<String, Object> recordData(HoSoBenhAn record) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", record.getMaHoSo());
        data.put("medical_record_id", record.getMaHoSo());
        data.put("patient_id", record.getBenhNhan().getMaBenhNhan());
        data.put("patient_name", record.getBenhNhan().getNguoi().getHoTen());
        data.put("template_id", record.getMaBieuMau());
        data.put("status", record.getTrangThai());
        data.put("record_type", record.getLoaiBenhAn());
        data.put("assigned_doctor_id", record.getBacSi() == null ? null : record.getBacSi().getMaNguoi());
        data.put("assigned_doctor_name", record.getBacSi() == null ? null : record.getBacSi().getHoTen());
        data.put("follow_up_date", record.getNgayHenTaiKham());
        data.put("created_by", record.getMaNguoiTao());
        data.put("created_at", record.getThoiDiemTao());
        data.put("updated_at", record.getThoiDiemCapNhat());
        data.put("accepted_at", record.getThoiDiemTiepNhan());
        data.put("completed_at", record.getThoiDiemHoanThanh());
        data.put("chief_complaint", record.getLyDoKham());
        data.put("examination", record.getGhiChu());
        data.put("diagnosis", record.getChanDoanXacDinh());
        data.put("instructions", record.getHuongXuTri());
        return data;
    }

    private boolean hasStaffAccount(long personId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM taikhoan a JOIN vaitro r ON r.ma_vai_tro=a.ma_vai_tro
                    WHERE a.ma_nguoi=? AND lower(r.ten_vai_tro) IN ('admin','director','doctor','bac_si','nurse','dieu_duong'))
                """, Boolean.class, personId));
    }

    private MaydayApiException missing() { return error("9992", "Không tìm thấy hồ sơ bệnh án"); }
    private MaydayApiException denied() { return error("1009", "Không có quyền truy cập hồ sơ"); }
    private MaydayApiException error(String code, String message) { return new MaydayApiException(code, message); }
}
