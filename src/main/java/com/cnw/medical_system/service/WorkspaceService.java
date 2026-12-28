package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.request.CreateWorkspacePatientRequest;
import com.cnw.medical_system.dto.response.WorkspacePatientResponse;
import com.cnw.medical_system.dto.response.WorkspaceVisitResponse;
import com.cnw.medical_system.entity.BenhNhan;
import com.cnw.medical_system.exception.ApiContractException;
import com.cnw.medical_system.repository.BenhNhanRepository;
import java.time.LocalDate;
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
    private final StaffOrganizationService organization;
    private final AuthenticationService registration;
    private final BenhNhanRepository patientRepository;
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
    public Map<String, Object> myOrganization(String authorization) {
        var account = auth.requireAccount(authorization);
        if (!auth.isStaff(account)) throw denied();
        return organization.describe(account.getNguoi().getMaNguoi());
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> patients(String authorization, String keyword, int page) {
        return patientRows(authorization, keyword, page, 200, 200, null, null, null, null);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> patientPage(String authorization, String keyword, int page, int size, String gender, Integer from, Integer to, List<String> provinces) {
        if (size < 1 || size > 100) throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Số bệnh nhân mỗi trang không hợp lệ");
        int year = java.time.Year.now().getValue();
        if ((gender != null && !java.util.Arrays.stream(gender.split(",", -1))
                .allMatch(java.util.Set.of("male", "female", "other", "unknown")::contains))
                || (from != null && (from < 1900 || from > year))
                || (to != null && (to < 1900 || to > year)) || (from != null && to != null && from > to)) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Giới tính hoặc khoảng năm sinh không hợp lệ");
        }
        String provinceFilter = null;
        if (provinces != null && !provinces.isEmpty()) {
            if (provinces.size() > 64 || provinces.stream().anyMatch(value ->
                    value.isBlank() || value.length() > 150 || value.indexOf(31) >= 0)) {
                throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Danh sách tỉnh/thành không hợp lệ");
            }
            provinceFilter = String.join(String.valueOf((char) 31), provinces.stream().map(String::strip).toList());
        }
        var rows = patientRows(authorization, keyword, page, size, size + 1, gender, from, to, provinceFilter);
        long totalRecords = patientCount(keyword, gender, from, to, provinceFilter);
        long totalPages = Math.max(1L, (totalRecords + size - 1L) / size);
        return Map.of("items", rows.subList(0, Math.min(size, rows.size())),
                "has_next", rows.size() > size, "total_records", totalRecords, "total_pages", totalPages);
    }

    private long patientCount(String keyword, String gender, Integer from, Integer to, String provinces) {
        return jdbc.queryForObject("""
                SELECT count(*)
                FROM benhnhan b JOIN nguoi n ON n.ma_nguoi=b.ma_benh_nhan
                WHERE (strpos(lower(n.ho_ten), lower(?)) > 0 OR strpos(n.so_dien_thoai, ?) > 0
                   OR lower('BN-' || b.ma_benh_nhan) = lower(?) OR CAST(b.ma_benh_nhan AS text) = ?
                   OR lower(b.ma_his) = lower(?))
                AND (CAST(? AS text) IS NULL OR CASE lower(n.gioi_tinh)
                   WHEN 'nam' THEN 'male' WHEN 'male' THEN 'male'
                   WHEN 'nữ' THEN 'female' WHEN 'nu' THEN 'female' WHEN 'female' THEN 'female'
                   WHEN 'khác' THEN 'other' WHEN 'khac' THEN 'other' WHEN 'kh' THEN 'other'
                   WHEN 'other' THEN 'other' ELSE 'unknown' END = ANY(string_to_array(?, ',')))
                AND (CAST(? AS int) IS NULL OR EXTRACT(YEAR FROM n.ngay_sinh) >= ?)
                AND (CAST(? AS int) IS NULL OR EXTRACT(YEAR FROM n.ngay_sinh) <= ?)
                AND (CAST(? AS text) IS NULL OR trim(n.dia_chi_tinh_tp)=ANY(string_to_array(?, chr(31))))
                """, Long.class, keyword.strip(), keyword.strip(), keyword.strip(), keyword.strip(), keyword.strip(),
                gender, gender, from, from, to, to, provinces, provinces);
    }

    private List<Map<String, Object>> patientRows(String authorization, String keyword, int page, int size, int fetch, String gender, Integer from, Integer to, String provinces) {
        if (!auth.isStaff(auth.requireAccount(authorization))) throw denied();
        if (page < 1) throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Trang không hợp lệ");
        return jdbc.query("""
                SELECT b.ma_benh_nhan AS id,n.ho_ten AS full_name,n.so_dien_thoai AS phone, n.gioi_tinh AS gender, CAST(EXTRACT(YEAR FROM n.ngay_sinh) AS int) AS birth_year,
                       n.dia_chi_tinh_tp AS province
                FROM benhnhan b JOIN nguoi n ON n.ma_nguoi=b.ma_benh_nhan
                WHERE (strpos(lower(n.ho_ten), lower(?)) > 0 OR strpos(n.so_dien_thoai, ?) > 0
                   OR lower('BN-' || b.ma_benh_nhan) = lower(?) OR CAST(b.ma_benh_nhan AS text) = ?
                   OR lower(b.ma_his) = lower(?))
                AND (CAST(? AS text) IS NULL OR CASE lower(n.gioi_tinh)
                   WHEN 'nam' THEN 'male' WHEN 'male' THEN 'male'
                   WHEN 'nữ' THEN 'female' WHEN 'nu' THEN 'female' WHEN 'female' THEN 'female'
                   WHEN 'khác' THEN 'other' WHEN 'khac' THEN 'other' WHEN 'kh' THEN 'other'
                   WHEN 'other' THEN 'other' ELSE 'unknown' END = ANY(string_to_array(?, ',')))
                AND (CAST(? AS int) IS NULL OR EXTRACT(YEAR FROM n.ngay_sinh) >= ?)
                AND (CAST(? AS int) IS NULL OR EXTRACT(YEAR FROM n.ngay_sinh) <= ?)
                AND (CAST(? AS text) IS NULL OR trim(n.dia_chi_tinh_tp)=ANY(string_to_array(?, chr(31))))
                ORDER BY n.ho_ten,b.ma_benh_nhan LIMIT ? OFFSET ?
                """, (row, index) -> {
            var entry = new java.util.LinkedHashMap<String, Object>();
            for (String key : java.util.List.of("id", "full_name", "phone", "gender", "birth_year", "province")) entry.put(key, row.getObject(key));
            return entry;
        }, keyword.strip(), keyword.strip(), keyword.strip(), keyword.strip(), keyword.strip(),
                gender, gender, from, from, to, to, provinces, provinces, fetch, (page - 1L) * size);
    }

    @Transactional(readOnly = true)
    public List<String> patientProvinces(String authorization) {
        if (!auth.isStaff(auth.requireAccount(authorization))) throw denied();
        return jdbc.queryForList("""
                SELECT DISTINCT trim(n.dia_chi_tinh_tp) AS province
                FROM benhnhan b JOIN nguoi n ON n.ma_nguoi=b.ma_benh_nhan
                WHERE trim(n.dia_chi_tinh_tp) <> ''
                ORDER BY province
                """, String.class);
    }

    @Transactional
    public WorkspacePatientResponse createPatient(String authorization, CreateWorkspacePatientRequest request) {
        if (!auth.isStaff(auth.requireAccount(authorization))) throw denied();
        // A patient created by staff signs in with the supplied phone as the username.
        request.setTenDangNhap(null);
        var account = registration.registerPatient(request);
        var person = account.getNguoi();
        person.setNgaySinh(request.getDateOfBirth());
        person.setDiaChiTinhTp(clean(request.getCityAddress()));
        person.setDiaChiXaPhuong(clean(request.getCommuneAddress()));
        person.setDiaChiSoNhaThonPho(clean(request.getHamletAddress()));

        var patient = findPatient(person.getMaNguoi());
        patient.setMaHis(clean(request.getMaHis()));
        patient.setNgheNghiep(clean(request.getCareer()));
        patient.setDanToc(clean(request.getEthnic()));
        patient.setBhytSoThe(clean(request.getHealthInsuranceNumber()));
        patient.setBhytGiaTriDen(request.getHealthInsuranceValidate());
        String kin = clean(request.getNextOfKinName()), kinAddress = clean(request.getNextOfKinAddress());
        patient.setNguoiNhaHoTenDiaChi(kin == null ? kinAddress : kinAddress == null ? kin : kin + " - " + kinAddress);
        patient.setNguoiNhaSoDienThoai(request.getNextOfKinPhone());
        patientRepository.flush();
        return patientData(patient);
    }

    @Transactional(readOnly = true)
    public WorkspacePatientResponse patient(String authorization, long id) {
        requirePatientAccess(authorization, id);
        return patientData(findPatient(id));
    }

    @Transactional(readOnly = true)
    public List<WorkspaceVisitResponse> visits(String authorization, long id) {
        requirePatientAccess(authorization, id);
        findPatient(id);
        var actor = auth.requireAccount(authorization);
        boolean owner = actor.getNguoi().getMaNguoi().equals(id);
        if (!owner && !auth.isDoctor(actor)) return List.of();
        long readerId = actor.getNguoi().getMaNguoi();

        return jdbc.query("""
                SELECT v.ma_phien_kham AS visit_id, r.ma_ho_so AS record_id, v.lan_kham_thu AS visit_number,
                       v.ngay_kham AS visit_date, v.loai_benh_an AS record_type, v.ma_bac_si AS doctor_id, doctor.ho_ten,
                       v.tom_tat_buoi_kham AS summary, v.dan_do AS instructions,
                       COALESCE(m.chan_doan_tai_kham, CASE WHEN v.lan_kham_thu=1 THEN r.chan_doan_ban_dau_phong_kham END) AS diagnosis,
                       v.ngay_hen_tai_kham AS follow_up_date
                FROM phienkham v JOIN hosobenhan r ON r.ma_ho_so=v.ma_ho_so JOIN nguoi doctor ON doctor.ma_nguoi=v.ma_bac_si
                LEFT JOIN phienkhamman m ON m.ma_phien_kham=v.ma_phien_kham
                WHERE r.ma_benh_nhan=? AND (? OR EXISTS (SELECT 1 FROM phienkham f WHERE f.ma_ho_so=r.ma_ho_so
                      AND f.lan_kham_thu=1 AND f.ma_bac_si=?))
                ORDER BY v.ngay_kham DESC, r.ma_ho_so DESC, v.lan_kham_thu DESC
                """, (row, index) -> new WorkspaceVisitResponse(row.getObject("visit_id", Long.class),
                row.getLong("record_id"), row.getInt("visit_number"), row.getObject("visit_date", LocalDate.class),
                row.getString("record_type"), row.getLong("doctor_id"), row.getString("ho_ten"),
                row.getString("summary"), row.getString("instructions"), row.getString("diagnosis"),
                row.getObject("follow_up_date", LocalDate.class)), id, owner, readerId);
    }

    private void requirePatientAccess(String authorization, long id) {
        var actor = auth.requireAccount(authorization);
        if (!auth.isStaff(actor) && actor.getNguoi().getMaNguoi() != id) throw denied();
    }

    private BenhNhan findPatient(long id) {
        return patientRepository.findById(id).orElseThrow(() ->
                new ApiContractException(HttpStatus.NOT_FOUND, "9992", "Không tìm thấy bệnh nhân"));
    }

    private WorkspacePatientResponse patientData(BenhNhan patient) {
        var person = patient.getNguoi();
        return new WorkspacePatientResponse(patient.getMaBenhNhan(), person.getHoTen(), person.getSoDienThoai(),
                person.getNgaySinh(), person.getGioiTinh(), person.getDiaChiTinhTp(), person.getDiaChiXaPhuong(),
                person.getDiaChiSoNhaThonPho(), patient.getMaHis(), patient.getNgheNghiep(), patient.getDanToc(),
                patient.getBhytSoThe(), patient.getBhytGiaTriDen(), patient.getNguoiNhaHoTenDiaChi(),
                patient.getNguoiNhaSoDienThoai());
    }

    private String clean(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private ApiContractException denied() {
        return new ApiContractException(HttpStatus.FORBIDDEN, "1009", "Không có quyền truy cập hồ sơ bệnh nhân");
    }
}
