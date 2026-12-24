package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Hồ sơ bệnh án trên hosobenhan/phienkham của DB chung.
 * CAP/MAN: hồ sơ mề đay chuẩn (có bảng con), TUY_CHINH: hồ sơ theo mẫu bệnh án do bác sĩ soạn.
 * Bác sĩ phụ trách là bác sĩ của phiên khám lần 1; mọi ghi chép lâm sàng do bác sĩ đó thực hiện.
 */
@Service
@RequiredArgsConstructor
public class MaydayRecordService {
    private static final Set<String> STATES = Set.of("draft", "pending", "in_progress", "completed", "cancelled");
    private static final String RECORD = """
            SELECT h.ma_ho_so, h.ma_benh_nhan, p.ho_ten AS patient_name, h.loai_benh_an, h.trang_thai, h.ma_mau_ban_dau,
                   h.thoi_diem_kham_lan_dau, h.ngay_ket_thuc_dieu_tri_ngoai_tru, h.chan_doan_ban_dau_phong_kham, h.ly_do_huy,
                   f.ma_bac_si AS doctor_id, d.ho_ten AS doctor_name,
                   l.ma_phien_kham AS visit_id, l.lan_kham_thu, l.tom_tat_buoi_kham, l.dan_do, l.huong_xu_tri_lan_sau,
                   l.ngay_hen_tai_kham, COALESCE(l.ma_mau, h.ma_mau_ban_dau) AS form_template, m.ma_code AS template_code,
                   COALESCE(h.thoi_diem_kham_lan_dau, s.thoi_diem_tao) AS created_at, s.ma_phieu AS classify_id, s.ket_qua_goi_y
            FROM hosobenhan h
            JOIN nguoi p ON p.ma_nguoi = h.ma_benh_nhan
            LEFT JOIN phienkham f ON f.ma_ho_so = h.ma_ho_so AND f.lan_kham_thu = 1
            LEFT JOIN nguoi d ON d.ma_nguoi = f.ma_bac_si
            LEFT JOIN LATERAL (SELECT * FROM phienkham v WHERE v.ma_ho_so = h.ma_ho_so ORDER BY v.lan_kham_thu DESC LIMIT 1) l ON true
            LEFT JOIN maubieu m ON m.ma_mau = COALESCE(l.ma_mau, h.ma_mau_ban_dau)
            LEFT JOIN LATERAL (SELECT t.ma_phieu, t.thoi_diem_tao, c.ket_qua_goi_y FROM phieutraloi t
                               JOIN phieuphanloai c ON c.ma_phieu = t.ma_phieu
                               WHERE t.ma_ho_so = h.ma_ho_so ORDER BY t.ma_phieu DESC LIMIT 1) s ON true
            """;

    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    private final DbActor actor;
    private final TemplateService templates;
    private final NotificationService notifications;
    private final ObjectMapper mapper;

    // ---------- tạo, tiếp nhận, hủy ----------

    /**
     * Bệnh nhân/điều dưỡng mở hồ sơ chờ tiếp nhận; bác sĩ mở hồ sơ thì tiếp nhận luôn.
     * Có template_id: hồ sơ TUY_CHINH theo mẫu; không có: CAP/MAN theo kết quả sàng lọc hoặc record_type.
     * template_id "CAP"/"MAN" được hiểu là loại bệnh án (tương thích API cũ, nơi mẫu mang sẵn loại mề đay).
     */
    @Transactional
    public Map<String, Object> create(TaiKhoan user, Map<String, Object> body) {
        if (auth.isAdmin(user)) throw denied();
        long patient = auth.isPatient(user) ? user.getNguoi().getMaNguoi() : positive(body.get("patient_id"), "patient_id");
        Integer exists = jdbc.queryForObject("SELECT count(*) FROM benhnhan WHERE ma_benh_nhan=?", Integer.class, patient);
        if (exists == null || exists == 0) throw new MaydayApiException("9992", "Không tìm thấy bệnh nhân");
        act(user);

        Long classify = body.get("classify_id") == null ? null : positive(body.get("classify_id"), "classify_id");
        String suggested = null;
        if (classify != null) {
            List<String> rows = jdbc.queryForList("""
                    SELECT c.ket_qua_goi_y FROM phieutraloi t JOIN phieuphanloai c ON c.ma_phieu=t.ma_phieu
                    WHERE t.ma_phieu=? AND t.ma_benh_nhan=? AND t.ma_ho_so IS NULL
                    """, String.class, classify, patient);
            if (rows.isEmpty()) throw new MaydayApiException("9992", "Không tìm thấy phiếu sàng lọc chưa dùng của bệnh nhân này");
            suggested = rows.get(0);
        }
        Long template = null;
        String type;
        Object templateKey = body.get("template_id");
        if ("CAP".equals(templateKey) || "MAN".equals(templateKey)) {
            type = (String) templateKey;
        } else if (templateKey != null && !String.valueOf(templateKey).isBlank()) {
            template = templates.usableRecordTemplate(String.valueOf(templateKey), user);
            type = "TUY_CHINH";
        } else {
            type = body.get("record_type") instanceof String value ? value.toUpperCase(Locale.ROOT) : suggested;
            if (!"CAP".equals(type) && !"MAN".equals(type)) {
                throw new MaydayApiException("1002", "Chọn mẫu bệnh án hoặc làm sàng lọc để xác định loại mề đay");
            }
        }
        Long id = jdbc.queryForObject("""
                INSERT INTO hosobenhan (ma_benh_nhan, loai_benh_an, trang_thai, ma_mau_ban_dau) VALUES (?,?,'pending',?)
                RETURNING ma_ho_so
                """, Long.class, patient, type, template);
        if ("CAP".equals(type)) jdbc.update("INSERT INTO benhanmaydaycap (ma_ho_so) VALUES (?)", id);
        if ("MAN".equals(type)) jdbc.update("INSERT INTO benhanmaydayman (ma_ho_so) VALUES (?)", id);
        if (classify != null) jdbc.update("UPDATE phieutraloi SET ma_ho_so=? WHERE ma_phieu=?", id, classify);
        if (auth.isDoctor(user)) return accept(id, user);
        return view(load(id), user);
    }

    /** Bác sĩ nhận hồ sơ chờ: tạo phiên khám lần 1 và chốt phiếu phân loại nếu có. */
    @Transactional
    public Map<String, Object> accept(long id, TaiKhoan user) {
        if (!auth.isDoctor(user)) throw denied();
        Map<String, Object> row = lock(id);
        if (!"pending".equals(row.get("trang_thai")) && !"draft".equals(row.get("trang_thai"))) {
            throw new MaydayApiException("1010", "Hồ sơ không ở trạng thái chờ tiếp nhận");
        }
        act(user);
        long doctor = user.getNguoi().getMaNguoi();
        Integer staff = jdbc.queryForObject("SELECT count(*) FROM nhanvien WHERE ma_nhan_vien=?", Integer.class, doctor);
        if (staff == null || staff == 0) {
            throw new MaydayApiException("1009", "Tài khoản bác sĩ chưa được gán chi nhánh, không thể tiếp nhận");
        }
        String type = (String) row.get("loai_benh_an");
        Long visit = jdbc.queryForObject("""
                INSERT INTO phienkham (ma_ho_so, ma_bac_si, ma_phong_kham, loai_benh_an, ngay_kham, lan_kham_thu, ma_mau)
                VALUES (?, ?, (SELECT ma_phong_kham FROM nhanvien WHERE ma_nhan_vien=?), ?, CURRENT_DATE, 1, ?)
                RETURNING ma_phien_kham
                """, Long.class, id, doctor, doctor, type, row.get("ma_mau_ban_dau"));
        subtypeVisit(type, visit);
        jdbc.update("""
                UPDATE hosobenhan SET trang_thai='in_progress', thoi_diem_kham_lan_dau=now(),
                       ngay_bat_dau_dieu_tri_ngoai_tru=CURRENT_DATE
                WHERE ma_ho_so=?
                """, id);
        jdbc.queryForList("""
                SELECT fn_xac_nhan_phan_loai(t.ma_phieu, t.ma_ho_so, ?)::text FROM phieutraloi t
                JOIN phieuphanloai c ON c.ma_phieu=t.ma_phieu
                WHERE t.ma_ho_so=? AND c.ma_nguoi_xac_nhan IS NULL
                """, doctor, id);
        notifications.recordEvent(((Number) row.get("ma_benh_nhan")).longValue(), id,
                "Bệnh án BA-" + id + " đã được bác sĩ tiếp nhận");
        return view(load(id), user);
    }

    @Transactional
    public Map<String, Object> cancel(long id, String status, TaiKhoan user) {
        if (!"cancelled".equals(status)) throw new MaydayApiException("1004", "Chỉ hỗ trợ chuyển sang cancelled");
        Map<String, Object> row = lock(id);
        // Quản trị viên được hủy (xóa mềm) hồ sơ ở mọi trạng thái; gọi lại trên hồ sơ đã hủy không lỗi.
        if (auth.isAdmin(user) && "cancelled".equals(row.get("trang_thai"))) return view(load(id), user);
        if (!auth.isAdmin(user) && Set.of("completed", "cancelled").contains(row.get("trang_thai"))) {
            throw new MaydayApiException("1010", "Hồ sơ đã đóng");
        }
        boolean owner = auth.isPatient(user) && same(row.get("ma_benh_nhan"), user) && "pending".equals(row.get("trang_thai"));
        if (!owner && !auth.isAdmin(user) && !assigned(row, user)) throw denied();
        act(user);
        jdbc.queryForObject("SELECT fn_huy_ho_so(?, ?, ?)", Boolean.class, id, user.getNguoi().getMaNguoi(), "Hủy trên DrMayDay");
        return view(load(id), user);
    }

    // ---------- đọc ----------

    /** Chi tiết đầy đủ khi có quyền xem nội dung lâm sàng; ném 1009 nếu không. */
    @Transactional(readOnly = true)
    public Map<String, Object> get(Long id, TaiKhoan user) {
        Map<String, Object> row = load(id);
        if (!clinical(row, user)) throw denied();
        return data(row, true);
    }

    @Transactional(readOnly = true)
    public boolean canRead(Long id, TaiKhoan user) {
        if (id == null) return false;
        List<Map<String, Object>> rows = jdbc.queryForList(RECORD + " WHERE h.ma_ho_so=?", id);
        return !rows.isEmpty() && clinical(rows.get(0), user);
    }

    /** Nhân viên xem được thông tin hàng đợi; nội dung lâm sàng chỉ cho bệnh nhân và bác sĩ phụ trách. */
    @Transactional(readOnly = true)
    public Map<String, Object> queueDetail(long id, TaiKhoan user) {
        return view(load(id), user);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(TaiKhoan user, int page, int limit, String status, Long patient, String type, String keyword) {
        if (auth.isPatient(user)) patient = user.getNguoi().getMaNguoi();
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" WHERE true");
        if (auth.isDoctor(user)) {
            where.append(" AND (f.ma_bac_si=? OR (h.trang_thai='pending' AND f.ma_phien_kham IS NULL))");
            args.add(user.getNguoi().getMaNguoi());
        } else if (auth.isNurse(user)) {
            where.append(" AND h.trang_thai='pending'");
        }
        if (patient != null) {
            where.append(" AND h.ma_benh_nhan=?");
            args.add(patient);
        }
        List<String> states = split(status);
        if (!states.isEmpty()) {
            if (!STATES.containsAll(states)) throw new MaydayApiException("1004", "Trạng thái không hợp lệ");
            where.append(" AND h.trang_thai = ANY (?)");
            args.add(states.toArray(String[]::new));
        }
        List<String> types = split(type).stream().map(value -> value.toUpperCase(Locale.ROOT)).toList();
        if (!types.isEmpty()) {
            where.append(" AND h.loai_benh_an = ANY (?)");
            args.add(types.toArray(String[]::new));
        }
        if (keyword != null && !keyword.isBlank()) {
            String clean = keyword.strip();
            where.append(" AND (strpos(lower(p.ho_ten), lower(?)) > 0 OR lower('ba-' || h.ma_ho_so)=lower(?) OR CAST(h.ma_ho_so AS text)=?)");
            args.addAll(List.of(clean, clean, clean));
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM (" + RECORD + where + ") x", Long.class, args.toArray());
        args.add(limit);
        args.add((long) (page - 1) * limit);
        List<Map<String, Object>> items = jdbc.queryForList(RECORD + where + " ORDER BY h.ma_ho_so DESC LIMIT ? OFFSET ?",
                args.toArray()).stream().map(row -> view(row, user)).toList();
        return Map.of("items", items, "total", total, "page", page, "limit", limit);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> history(long patient, TaiKhoan user) {
        if (auth.isPatient(user) && patient != user.getNguoi().getMaNguoi()) throw denied();
        if (!auth.isPatient(user) && !auth.isStaff(user)) throw denied();
        return jdbc.queryForList(RECORD + " WHERE h.ma_benh_nhan=? ORDER BY h.ma_ho_so DESC", patient).stream()
                .map(row -> view(row, user)).toList();
    }

    // ---------- phiên khám ----------

    @Transactional(readOnly = true)
    public List<Map<String, Object>> visits(long id, TaiKhoan user) {
        get(id, user);
        return jdbc.queryForList("""
                SELECT v.ma_phien_kham AS id, v.lan_kham_thu AS number, v.ngay_kham AS visit_date, v.ma_bac_si AS doctor_id,
                       n.ho_ten AS doctor_name, v.tom_tat_buoi_kham AS summary, v.dan_do AS instructions,
                       v.huong_xu_tri_lan_sau AS next_plan, v.ngay_hen_tai_kham AS follow_up_date,
                       COALESCE(m.chan_doan_tai_kham, CASE WHEN v.lan_kham_thu=1 THEN h.chan_doan_ban_dau_phong_kham END) AS diagnosis
                FROM phienkham v JOIN nguoi n ON n.ma_nguoi=v.ma_bac_si JOIN hosobenhan h ON h.ma_ho_so=v.ma_ho_so
                LEFT JOIN phienkhamman m ON m.ma_phien_kham=v.ma_phien_kham
                WHERE v.ma_ho_so=? ORDER BY v.lan_kham_thu DESC
                """, id);
    }

    /** Ghi nội dung phiên khám mới nhất. */
    @Transactional
    public Map<String, Object> examine(long id, TaiKhoan user, Map<String, Object> body) {
        Map<String, Object> row = writable(id, user);
        writeNotes(row, ((Number) row.get("visit_id")).longValue(), body);
        return Map.of("visit_id", row.get("visit_id"));
    }

    /** Tái khám: phiên mới lan_kham_thu+1 của bác sĩ phụ trách. */
    @Transactional
    public Map<String, Object> followUp(long id, TaiKhoan user, Map<String, Object> body) {
        Map<String, Object> row = writable(id, user);
        String type = (String) row.get("loai_benh_an");
        Long template = null;
        if ("TUY_CHINH".equals(type)) {
            template = jdbc.query("""
                    SELECT n.ma_mau FROM maubieu o
                    JOIN maubieu n ON n.ma_code=o.ma_code AND n.trang_thai='DANG_DUNG' AND n.loai_mau='BENH_AN'
                    WHERE o.ma_mau=? ORDER BY n.phien_ban DESC LIMIT 1
                    """, (rs, n) -> rs.getLong(1), row.get("ma_mau_ban_dau")).stream().findFirst()
                    .orElseThrow(() -> new MaydayApiException("1010", "Mẫu bệnh án của hồ sơ đã ngừng dùng; không mở phiên tái khám được"));
        }
        long doctor = user.getNguoi().getMaNguoi();
        Long visit = jdbc.queryForObject("""
                INSERT INTO phienkham (ma_ho_so, ma_bac_si, ma_phong_kham, loai_benh_an, ngay_kham, lan_kham_thu, ma_mau)
                VALUES (?, ?, (SELECT ma_phong_kham FROM nhanvien WHERE ma_nhan_vien=?), ?, CURRENT_DATE,
                        (SELECT max(lan_kham_thu) + 1 FROM phienkham WHERE ma_ho_so=?), ?)
                RETURNING ma_phien_kham
                """, Long.class, id, doctor, doctor, type, id, template);
        subtypeVisit(type, visit);
        writeNotes(row, visit, body);
        return Map.of("visit_id", visit);
    }

    @Transactional
    public Map<String, Object> complete(long id, TaiKhoan user, Map<String, Object> body) {
        Map<String, Object> row = writable(id, user);
        if (body != null && !body.isEmpty()) writeNotes(row, ((Number) row.get("visit_id")).longValue(), body);
        jdbc.update("UPDATE hosobenhan SET trang_thai='completed', ngay_ket_thuc_dieu_tri_ngoai_tru=CURRENT_DATE WHERE ma_ho_so=?", id);
        notifications.recordEvent(((Number) row.get("ma_benh_nhan")).longValue(), id, "Bệnh án BA-" + id + " đã hoàn tất");
        return Map.of("visit_id", row.get("visit_id"));
    }

    // ---------- phiếu bệnh án theo mẫu (TUY_CHINH) ----------

    @Transactional(readOnly = true)
    public Map<String, Object> form(long id, TaiKhoan user) {
        Map<String, Object> row = load(id);
        if (!clinical(row, user)) throw denied();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("template", row.get("form_template") == null ? null
                : templates.detailOf(((Number) row.get("form_template")).longValue(), user));
        data.put("answers", answers(row));
        data.put("editable", editable(row, user));
        return data;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listAnswers(long id, TaiKhoan user) {
        Map<String, Object> row = load(id);
        if (!clinical(row, user)) throw denied();
        return answers(row);
    }

    /** Lưu câu trả lời vào phiếu của phiên khám mới nhất (DB chỉ cho bác sĩ của phiên ghi). */
    @Transactional
    public Map<String, Object> saveAnswers(long id, TaiKhoan user, Map<String, Object> body) {
        Map<String, Object> row = writable(id, user);
        if (!"TUY_CHINH".equals(row.get("loai_benh_an"))) {
            throw new MaydayApiException("1010", "Hồ sơ mề đay chuẩn không dùng phiếu theo mẫu");
        }
        if (!(body.get("answers") instanceof List<?> list) || list.isEmpty()) throw new MaydayApiException("1002", "Thiếu answers");
        long visit = ((Number) row.get("visit_id")).longValue();
        Long form = jdbc.query("SELECT ma_phieu FROM phieutraloi WHERE ma_phien_kham=?", (rs, n) -> rs.getLong(1), visit)
                .stream().findFirst().orElse(null);
        if (form == null) {
            form = jdbc.queryForObject("""
                    INSERT INTO phieutraloi (ma_mau, ma_benh_nhan, ma_ho_so, ma_nguoi_tra_loi, ma_phien_kham)
                    SELECT ma_mau, ?, ?, ?, ma_phien_kham FROM phienkham WHERE ma_phien_kham=? RETURNING ma_phieu
                    """, Long.class, row.get("ma_benh_nhan"), id, user.getNguoi().getMaNguoi(), visit);
        }
        Map<String, Object> values = new LinkedHashMap<>();
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> answer)) throw new MaydayApiException("1003", "Mỗi câu trả lời phải là object");
            Map<String, Object> question = question(form, answer.get("question_id"));
            values.put((String) question.get("ma_code"), value(question, answer));
        }
        jdbc.queryForObject("SELECT fn_luu_cau_tra_loi(?, ?::jsonb)", Integer.class, form, json(values));
        return Map.of("answers", answers(load(id)));
    }

    // ---------- nội bộ ----------

    private List<Map<String, Object>> answers(Map<String, Object> row) {
        if (row.get("visit_id") == null) return List.of();
        return jdbc.query("""
                SELECT c.ma_cau_tra_loi, c.ma_cau_hoi, q.loai_cau_hoi, c.gia_tri_chu, c.gia_tri_so, c.gia_tri_ngay,
                       c.gia_tri_co_khong, c.ma_lua_chon,
                       (SELECT array_agg(x.ma_lua_chon::text) FROM cautraloiluachon x WHERE x.ma_cau_tra_loi=c.ma_cau_tra_loi) AS nhieu
                FROM phieutraloi t JOIN cautraloi c ON c.ma_phieu=t.ma_phieu JOIN cauhoi q ON q.ma_cau_hoi=c.ma_cau_hoi
                WHERE t.ma_phien_kham=?
                """, (rs, n) -> {
            Map<String, Object> answer = new LinkedHashMap<>();
            answer.put("answer_id", rs.getLong("ma_cau_tra_loi"));
            answer.put("question_id", String.valueOf(rs.getLong("ma_cau_hoi")));
            switch (rs.getString("loai_cau_hoi")) {
                case "CHON_MOT" -> answer.put("question_option_id", rs.getLong("ma_lua_chon"));
                case "CHON_NHIEU" -> answer.put("answer_value", Map.of("values",
                        rs.getArray("nhieu") == null ? List.of() : Arrays.asList((String[]) rs.getArray("nhieu").getArray())));
                case "SO" -> answer.put("answer_text", rs.getBigDecimal("gia_tri_so") == null ? null
                        : rs.getBigDecimal("gia_tri_so").stripTrailingZeros().toPlainString());
                case "NGAY" -> answer.put("answer_text", rs.getString("gia_tri_ngay"));
                case "CO_KHONG" -> answer.put("answer_text", rs.getObject("gia_tri_co_khong") == null ? null
                        : String.valueOf(rs.getBoolean("gia_tri_co_khong")));
                default -> answer.put("answer_text", rs.getString("gia_tri_chu"));
            }
            return answer;
        }, row.get("visit_id"));
    }

    private Map<String, Object> question(long form, Object key) {
        String id = key == null ? "" : String.valueOf(key);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT q.ma_cau_hoi, q.ma_code, q.loai_cau_hoi FROM phieutraloi t JOIN cauhoi q ON q.ma_mau=t.ma_mau
                WHERE t.ma_phieu=? AND (CAST(q.ma_cau_hoi AS text)=? OR q.ma_code=?)
                """, form, id, id);
        if (rows.isEmpty()) throw new MaydayApiException("9992", "Câu hỏi " + id + " không thuộc mẫu của hồ sơ");
        return rows.get(0);
    }

    /** Đổi câu trả lời từ giao diện (mã lựa chọn số hoặc mã chữ) sang giá trị fn_luu_cau_tra_loi nhận. */
    private Object value(Map<String, Object> question, Map<?, ?> answer) {
        long questionId = ((Number) question.get("ma_cau_hoi")).longValue();
        String type = (String) question.get("loai_cau_hoi");
        if ("CHON_NHIEU".equals(type)) {
            Object raw = answer.get("answer_value") instanceof Map<?, ?> wrapped ? wrapped.get("values") : answer.get("answer_value");
            if (!(raw instanceof List<?> values)) throw new MaydayApiException("1003", "Câu chọn nhiều cần danh sách lựa chọn");
            if (values.isEmpty()) return null;
            return values.stream().map(value -> option(questionId, value)).toList();
        }
        if ("CHON_MOT".equals(type)) {
            Object raw = answer.get("question_option_id") != null ? answer.get("question_option_id") : answer.get("answer_text");
            return raw == null || String.valueOf(raw).isBlank() ? null : option(questionId, raw);
        }
        Object raw = answer.get("answer_text");
        String text = raw == null ? "" : String.valueOf(raw).strip();
        if (text.isEmpty()) return null;
        if (text.length() > 2000) throw new MaydayApiException("1004", "Câu trả lời quá dài");
        return switch (type) {
            case "SO" -> {
                try {
                    yield new BigDecimal(text);
                } catch (NumberFormatException e) {
                    throw new MaydayApiException("1004", "Câu trả lời phải là số");
                }
            }
            case "CO_KHONG" -> Set.of("true", "1", "co", "có").contains(text.toLowerCase(Locale.ROOT));
            case "NGAY" -> {
                try {
                    yield LocalDate.parse(text).toString();
                } catch (Exception e) {
                    throw new MaydayApiException("1004", "Ngày không hợp lệ");
                }
            }
            default -> text;
        };
    }

    private String option(long question, Object value) {
        String key = String.valueOf(value);
        return jdbc.query("SELECT ma_code FROM luachon WHERE ma_cau_hoi=? AND (CAST(ma_lua_chon AS text)=? OR ma_code=?)",
                        (rs, n) -> rs.getString(1), question, key, key).stream().findFirst()
                .orElseThrow(() -> new MaydayApiException("1004", "Lựa chọn không thuộc câu hỏi"));
    }

    private void writeNotes(Map<String, Object> row, long visit, Map<String, Object> body) {
        String examination = text(body, "examination", 4000);
        String instructions = text(body, "instructions", 4000);
        String plan = text(body, "next_plan", 4000);
        LocalDate followUp = date(body == null ? null : body.get("follow_up_date"));
        jdbc.update("""
                UPDATE phienkham SET tom_tat_buoi_kham=COALESCE(?, tom_tat_buoi_kham), dan_do=COALESCE(?, dan_do),
                       huong_xu_tri_lan_sau=COALESCE(?, huong_xu_tri_lan_sau), ngay_hen_tai_kham=?
                WHERE ma_phien_kham=?
                """, examination, instructions, plan, followUp, visit);
        String diagnosis = text(body, "diagnosis", 4000);
        if (diagnosis == null) return;
        Boolean first = jdbc.queryForObject("SELECT lan_kham_thu=1 FROM phienkham WHERE ma_phien_kham=?", Boolean.class, visit);
        if (Boolean.TRUE.equals(first) || !"MAN".equals(row.get("loai_benh_an"))) {
            jdbc.update("UPDATE hosobenhan SET chan_doan_ban_dau_phong_kham=? WHERE ma_ho_so=?", diagnosis, row.get("ma_ho_so"));
        } else {
            jdbc.update("UPDATE phienkhamman SET chan_doan_tai_kham=? WHERE ma_phien_kham=?", diagnosis, visit);
        }
    }

    private void subtypeVisit(String type, long visit) {
        if ("CAP".equals(type)) jdbc.update("INSERT INTO phienkhamcap (ma_phien_kham) VALUES (?)", visit);
        if ("MAN".equals(type)) jdbc.update("INSERT INTO phienkhamman (ma_phien_kham) VALUES (?)", visit);
    }

    /** Hồ sơ đang khám mà người dùng là bác sĩ phụ trách; đặt định danh cho trigger. */
    Map<String, Object> writable(long id, TaiKhoan user) {
        Map<String, Object> row = lock(id);
        if (!assigned(row, user)) throw denied();
        if (!"in_progress".equals(row.get("trang_thai"))) throw new MaydayApiException("1010", "Hồ sơ không ở trạng thái đang khám");
        act(user);
        return row;
    }

    private Map<String, Object> lock(long id) {
        List<Long> found = jdbc.query("SELECT ma_ho_so FROM hosobenhan WHERE ma_ho_so=? FOR UPDATE", (rs, n) -> rs.getLong(1), id);
        if (found.isEmpty()) throw missing();
        return load(id);
    }

    private Map<String, Object> load(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList(RECORD + " WHERE h.ma_ho_so=?", id);
        if (rows.isEmpty()) throw missing();
        return rows.get(0);
    }

    private boolean editable(Map<String, Object> row, TaiKhoan user) {
        return assigned(row, user) && "in_progress".equals(row.get("trang_thai"));
    }

    private boolean assigned(Map<String, Object> row, TaiKhoan user) {
        return auth.isDoctor(user) && row.get("doctor_id") != null && same(row.get("doctor_id"), user);
    }

    private boolean clinical(Map<String, Object> row, TaiKhoan user) {
        if (auth.isPatient(user)) return same(row.get("ma_benh_nhan"), user);
        return assigned(row, user);
    }

    private Map<String, Object> view(Map<String, Object> row, TaiKhoan user) {
        if (clinical(row, user)) return data(row, true);
        if (auth.isStaff(user)) return data(row, false);
        throw denied();
    }

    private Map<String, Object> data(Map<String, Object> row, boolean clinical) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", row.get("ma_ho_so"));
        data.put("medical_record_id", row.get("ma_ho_so"));
        data.put("patient_id", row.get("ma_benh_nhan"));
        data.put("patient_name", row.get("patient_name"));
        data.put("record_type", row.get("loai_benh_an"));
        data.put("status", row.get("trang_thai"));
        data.put("assigned_doctor_id", row.get("doctor_id"));
        data.put("assigned_doctor_name", row.get("doctor_name"));
        data.put("created_at", row.get("created_at"));
        data.put("accepted_at", row.get("thoi_diem_kham_lan_dau"));
        data.put("completed_at", row.get("ngay_ket_thuc_dieu_tri_ngoai_tru"));
        data.put("classify_id", row.get("classify_id"));
        data.put("classified_type", row.get("ket_qua_goi_y"));
        data.put("clinical_access", clinical);
        if (!clinical) return data;
        data.put("template_id", row.get("form_template") == null ? null : String.valueOf(row.get("form_template")));
        data.put("template_code", row.get("template_code"));
        data.put("visit_id", row.get("visit_id"));
        data.put("visit_number", row.get("lan_kham_thu"));
        data.put("examination", row.get("tom_tat_buoi_kham"));
        data.put("diagnosis", row.get("chan_doan_ban_dau_phong_kham"));
        data.put("instructions", row.get("dan_do"));
        data.put("next_plan", row.get("huong_xu_tri_lan_sau"));
        data.put("follow_up_date", row.get("ngay_hen_tai_kham"));
        data.put("cancel_reason", row.get("ly_do_huy"));
        return data;
    }

    private void act(TaiKhoan user) {
        actor.act(user.getNguoi().getMaNguoi());
    }

    private static boolean same(Object id, TaiKhoan user) {
        return id instanceof Number number && number.longValue() == user.getNguoi().getMaNguoi();
    }

    private static List<String> split(String value) {
        if (value == null || value.isBlank()) return List.of();
        return Arrays.stream(value.split(",")).map(String::strip).filter(item -> !item.isEmpty()).toList();
    }

    private static String text(Map<String, Object> body, String key, int max) {
        Object value = body == null ? null : body.get(key);
        if (value == null) return null;
        if (!(value instanceof String text)) throw new MaydayApiException("1003", key + " phải là chuỗi");
        String clean = text.strip();
        if (clean.length() > max) throw new MaydayApiException("1004", key + " quá dài");
        return clean.isEmpty() ? null : clean;
    }

    private static LocalDate date(Object value) {
        if (value == null || String.valueOf(value).isBlank()) return null;
        try {
            LocalDate date = LocalDate.parse(String.valueOf(value));
            if (date.isBefore(LocalDate.now())) throw new MaydayApiException("1004", "Ngày hẹn tái khám phải từ hôm nay trở đi");
            return date;
        } catch (java.time.format.DateTimeParseException e) {
            throw new MaydayApiException("1004", "Ngày hẹn tái khám không hợp lệ");
        }
    }

    private static long positive(Object value, String field) {
        if (value == null) throw new MaydayApiException("1002", "Thiếu " + field);
        if (!(value instanceof Integer || value instanceof Long)) throw new MaydayApiException("1003", field + " phải là số nguyên");
        long id = ((Number) value).longValue();
        if (id <= 0) throw new MaydayApiException("1004", field + " không hợp lệ");
        return id;
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static MaydayApiException denied() {
        return new MaydayApiException("1009", "Không có quyền truy cập hồ sơ này");
    }

    private static MaydayApiException missing() {
        return new MaydayApiException("9992", "Không tìm thấy hồ sơ bệnh án");
    }
}
