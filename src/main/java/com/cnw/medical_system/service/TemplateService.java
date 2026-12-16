package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Biểu mẫu động trên maubieu/phanmau/cauhoi/luachon của DB chung.
 * BENH_AN: bác sĩ là tác giả, chỉ sửa khi còn NHAP, chia sẻ RIENG_TU/CONG_KHAI.
 * PHAN_LOAI: quản trị viên soạn bộ câu hỏi sàng lọc; chỉ một bộ được DANG_DUNG.
 */
@Service
@RequiredArgsConstructor
public class TemplateService {
    public static final String RECORD = "BENH_AN";
    public static final String SCREENING = "PHAN_LOAI";
    private static final Map<String, String> TO_DB = Map.of("text", "CHU", "textarea", "CHU", "number", "SO",
            "date", "NGAY", "boolean", "CO_KHONG", "radio", "CHON_MOT", "select", "CHON_MOT", "checkbox", "CHON_NHIEU");
    private static final Map<String, String> FROM_DB = Map.of("CHU", "text", "SO", "number", "NGAY", "date",
            "CO_KHONG", "boolean", "CHON_MOT", "radio", "CHON_NHIEU", "checkbox");

    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    private final DbActor actor;
    private final ObjectMapper mapper;

    // ---------- đọc ----------

    @Transactional(readOnly = true)
    public Map<String, Object> list(TaiKhoan user, String type, int page, int limit) {
        if (page < 1 || limit < 1 || limit > 100) throw error("1004", "Tham số phân trang không hợp lệ");
        String scope = visibility(user);
        List<Object> args = new ArrayList<>(scopeArgs(user));
        String filter = "";
        if (type != null && !type.isBlank()) {
            filter = " AND m.loai_mau=?";
            args.add(type.toUpperCase(Locale.ROOT));
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM maubieu m WHERE " + scope + filter, Long.class, args.toArray());
        args.add(limit);
        args.add((long) (page - 1) * limit);
        var items = jdbc.query("SELECT m.ma_mau FROM maubieu m WHERE " + scope + filter
                        + " ORDER BY m.loai_mau, m.ma_code, m.phien_ban DESC LIMIT ? OFFSET ?",
                (rs, n) -> rs.getLong(1), args.toArray()).stream().map(id -> detail(id, user)).toList();
        return Map.of("items", items, "total", total, "page", page, "limit", limit);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(String key, TaiKhoan user) {
        return detail(resolve(key, user), user);
    }

    /** Mẫu bệnh án đang dùng mà người dùng được chọn khi mở hồ sơ. */
    public Long usableRecordTemplate(String key, TaiKhoan user) {
        long id = resolve(key, user);
        var row = jdbc.queryForMap("SELECT loai_mau, trang_thai FROM maubieu WHERE ma_mau=?", id);
        if (!RECORD.equals(row.get("loai_mau")) || !"DANG_DUNG".equals(row.get("trang_thai"))) {
            throw error("9992", "Không tìm thấy mẫu bệnh án đang dùng");
        }
        return id;
    }

    // ---------- mẫu ----------

    @Transactional
    public Map<String, Object> create(TaiKhoan user, JsonNode body) {
        String type = body.hasNonNull("template_type") ? text(body, "template_type", 30).toUpperCase(Locale.ROOT)
                : auth.isAdmin(user) ? SCREENING : RECORD;
        if (RECORD.equals(type) && !auth.isDoctor(user)) throw error("1009", "Chỉ bác sĩ được soạn mẫu bệnh án");
        if (SCREENING.equals(type) && !auth.isAdmin(user)) throw error("1009", "Chỉ quản trị viên được soạn bộ câu hỏi phân loại");
        if (!RECORD.equals(type) && !SCREENING.equals(type)) throw error("1004", "Loại mẫu không hợp lệ");
        String code = code(body.path("code_template"), "Mã biểu mẫu");
        String name = required(body, "name", 200);
        String sharing = RECORD.equals(type) ? sharing(body.path("sharing"), "RIENG_TU") : null;
        act(user);
        Long id = jdbc.queryForObject("""
                INSERT INTO maubieu (ma_code, phien_ban, loai_mau, ten_mau, mo_ta, ma_nguoi_tao, pham_vi_chia_se)
                VALUES (?, COALESCE((SELECT max(phien_ban) + 1 FROM maubieu WHERE ma_code=?), 1), ?, ?, ?, ?, ?)
                RETURNING ma_mau
                """, Long.class, code, code, type, name, optional(body, "description", 2000),
                user.getNguoi().getMaNguoi(), sharing);
        return detail(id, user);
    }

    @Transactional
    public Map<String, Object> update(String key, TaiKhoan user, JsonNode body) {
        long id = resolveOwned(key, user);
        act(user);
        var current = jdbc.queryForMap("SELECT loai_mau, trang_thai FROM maubieu WHERE ma_mau=?", id);
        boolean draft = "NHAP".equals(current.get("trang_thai"));
        if (draft && (body.has("name") || body.has("description"))) {
            jdbc.update("UPDATE maubieu SET ten_mau=COALESCE(?, ten_mau), mo_ta=CASE WHEN ? THEN ? ELSE mo_ta END WHERE ma_mau=?",
                    body.has("name") ? required(body, "name", 200) : null, body.has("description"),
                    optional(body, "description", 2000), id);
        } else if (!draft && (body.has("name") || body.has("description"))) {
            throw error("1010", "Mẫu đã phát hành, chỉ được đổi trạng thái hoặc phạm vi chia sẻ; hãy tạo phiên bản mới");
        }
        if (body.has("sharing")) {
            if (!RECORD.equals(current.get("loai_mau"))) throw error("1004", "Chỉ mẫu bệnh án có phạm vi chia sẻ");
            jdbc.update("UPDATE maubieu SET pham_vi_chia_se=? WHERE ma_mau=?", sharing(body.path("sharing"), null), id);
        }
        String status = body.hasNonNull("status") ? text(body, "status", 20).toUpperCase(Locale.ROOT)
                : body.has("is_active") ? (List.of("1", "true").contains(body.path("is_active").asText()) ? "DANG_DUNG" : "NGUNG_DUNG") : null;
        if (status != null && !status.equals(current.get("trang_thai"))) {
            switch (status) {
                case "DANG_DUNG" -> {
                    if (!draft) throw error("1010", "Mẫu đã ngừng dùng; hãy tạo phiên bản mới");
                    jdbc.queryForObject("SELECT fn_phat_hanh_mau(?)::text", String.class, id);
                }
                case "NGUNG_DUNG" -> {
                    if (draft) throw error("1010", "Mẫu nháp phải phát hành trước khi ngừng dùng");
                    jdbc.update("UPDATE maubieu SET trang_thai='NGUNG_DUNG' WHERE ma_mau=?", id);
                }
                default -> throw error("1004", "Trạng thái mẫu không hợp lệ");
            }
        }
        return detail(id, user);
    }

    /** Bản mới: cùng mã (phiên bản kế tiếp) khi là tác giả, hoặc mã mới khi sao chép mẫu công khai của người khác. */
    @Transactional
    public Map<String, Object> copy(String key, TaiKhoan user, JsonNode body) {
        if (!auth.isDoctor(user)) throw error("1009", "Chỉ bác sĩ được sao chép mẫu bệnh án");
        long source = resolve(key, user);
        String newCode = body != null && body.hasNonNull("code_template") ? code(body.path("code_template"), "Mã biểu mẫu") : null;
        act(user);
        Long id = jdbc.queryForObject("SELECT fn_sao_chep_mau_benh_an(?, ?)", Long.class, source, newCode);
        return detail(id, user);
    }

    @Transactional
    public void delete(String key, TaiKhoan user) {
        long id = resolveOwned(key, user);
        act(user);
        jdbc.update("DELETE FROM maubieu WHERE ma_mau=?", id);
    }

    // ---------- phần ----------

    @Transactional
    public Map<String, Object> addSection(String key, TaiKhoan user, JsonNode body) {
        long template = resolveOwned(key, user);
        act(user);
        int order = place("phanmau", "ma_mau", template, "thu_tu", body.path("order"));
        Long id = jdbc.queryForObject("INSERT INTO phanmau (ma_mau, tieu_de, mo_ta, thu_tu) VALUES (?,?,?,?) RETURNING ma_phan",
                Long.class, template, required(body, "title", 200), optional(body, "description", 2000), order);
        return section(id);
    }

    @Transactional
    public Map<String, Object> updateSection(String key, String sectionId, TaiKhoan user, JsonNode body) {
        long template = resolveOwned(key, user);
        long id = sectionIn(template, sectionId);
        act(user);
        if (body.hasNonNull("order")) {
            int order = number(body.path("order"), "order");
            jdbc.update("UPDATE phanmau SET thu_tu=thu_tu+1 WHERE ma_mau=? AND thu_tu>=? AND ma_phan<>?", template, order, id);
            jdbc.update("UPDATE phanmau SET thu_tu=? WHERE ma_phan=?", order, id);
        }
        if (body.has("title")) jdbc.update("UPDATE phanmau SET tieu_de=? WHERE ma_phan=?", required(body, "title", 200), id);
        if (body.has("description")) jdbc.update("UPDATE phanmau SET mo_ta=? WHERE ma_phan=?", optional(body, "description", 2000), id);
        return section(id);
    }

    @Transactional
    public void deleteSection(String key, String sectionId, TaiKhoan user) {
        long template = resolveOwned(key, user);
        long id = sectionIn(template, sectionId);
        act(user);
        jdbc.update("DELETE FROM phanmau WHERE ma_phan=?", id);
    }

    // ---------- câu hỏi ----------

    @Transactional
    public Map<String, Object> addQuestion(String key, String sectionId, TaiKhoan user, JsonNode body) {
        long template = resolveOwned(key, user);
        long section = sectionIn(template, sectionId);
        act(user);
        String type = type(body.path("type_question"));
        String code = code(body.path("question_id"), "Mã câu hỏi");
        int order = place("cauhoi", "ma_phan", section, "thu_tu", body.path("order"));
        Long id = jdbc.queryForObject("""
                INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu, don_vi,
                    gia_tri_nho_nhat, gia_tri_lon_nhat)
                VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING ma_cau_hoi
                """, Long.class, template, section, code, required(body, "question_text", 2000), type,
                flag(body.path("is_required")), order, "SO".equals(type) ? optional(body, "unit", 30) : null,
                "SO".equals(type) ? decimal(body.path("min_value")) : null, "SO".equals(type) ? decimal(body.path("max_value")) : null);
        writeOptions(id, type, body.path("options"));
        return question(id);
    }

    @Transactional
    public Map<String, Object> updateQuestion(String key, String sectionId, String questionId, TaiKhoan user, JsonNode body) {
        long template = resolveOwned(key, user);
        long id = questionIn(template, sectionId, questionId);
        act(user);
        String type = body.hasNonNull("type_question") ? type(body.path("type_question"))
                : jdbc.queryForObject("SELECT loai_cau_hoi FROM cauhoi WHERE ma_cau_hoi=?", String.class, id);
        if (body.hasNonNull("type_question")) {
            jdbc.update("DELETE FROM luachon WHERE ma_cau_hoi=?", id);
            jdbc.update("""
                    UPDATE cauhoi SET loai_cau_hoi=?, don_vi=NULL, gia_tri_nho_nhat=NULL, gia_tri_lon_nhat=NULL
                    WHERE ma_cau_hoi=?
                    """, type, id);
        }
        if (body.has("question_text")) jdbc.update("UPDATE cauhoi SET noi_dung=? WHERE ma_cau_hoi=?", required(body, "question_text", 2000), id);
        if (body.has("is_required")) jdbc.update("UPDATE cauhoi SET bat_buoc=? WHERE ma_cau_hoi=?", flag(body.path("is_required")), id);
        if (body.hasNonNull("order")) {
            int order = number(body.path("order"), "order");
            jdbc.update("UPDATE cauhoi SET thu_tu=thu_tu+1 WHERE ma_phan=(SELECT ma_phan FROM cauhoi WHERE ma_cau_hoi=?) AND thu_tu>=? AND ma_cau_hoi<>?",
                    id, order, id);
            jdbc.update("UPDATE cauhoi SET thu_tu=? WHERE ma_cau_hoi=?", order, id);
        }
        if ("SO".equals(type) && (body.has("unit") || body.has("min_value") || body.has("max_value"))) {
            jdbc.update("UPDATE cauhoi SET don_vi=?, gia_tri_nho_nhat=?, gia_tri_lon_nhat=? WHERE ma_cau_hoi=?",
                    optional(body, "unit", 30), decimal(body.path("min_value")), decimal(body.path("max_value")), id);
        }
        if (body.has("options") || body.hasNonNull("type_question")) writeOptions(id, type, body.path("options"));
        return question(id);
    }

    /** Điều kiện hiển thị: hiện câu này khi câu cha được trả lời bằng một trong các mã lựa chọn. */
    @Transactional
    public Map<String, Object> setCondition(String key, String sectionId, String questionId, TaiKhoan user, JsonNode body) {
        long template = resolveOwned(key, user);
        long id = questionIn(template, sectionId, questionId);
        act(user);
        JsonNode parentCode = body.path("parent_question_id");
        if (parentCode.isNull() || parentCode.isMissingNode() || parentCode.asText().isBlank()) {
            jdbc.update("UPDATE cauhoi SET ma_cau_hoi_cha=NULL, dieu_kien_hien_thi=NULL WHERE ma_cau_hoi=?", id);
            return question(id);
        }
        Long parent = jdbc.query("SELECT ma_cau_hoi FROM cauhoi WHERE ma_mau=? AND ma_code=?",
                (rs, n) -> rs.getLong(1), template, parentCode.asText()).stream().findFirst()
                .orElseThrow(() -> error("9992", "Không tìm thấy câu hỏi cha"));
        if (parent == id) throw error("1004", "Câu hỏi không thể phụ thuộc chính nó");
        List<String> answers = new ArrayList<>();
        body.path("answers").forEach(value -> answers.add(value.asText()));
        if (answers.isEmpty()) throw error("1002", "Chọn ít nhất một đáp án của câu hỏi cha");
        Integer valid = jdbc.queryForObject("SELECT count(*) FROM luachon WHERE ma_cau_hoi=? AND ma_code = ANY (?)",
                Integer.class, parent, answers.toArray(String[]::new));
        if (valid == null || valid != answers.size()) throw error("1004", "Đáp án điều kiện không thuộc câu hỏi cha");
        jdbc.update("UPDATE cauhoi SET ma_cau_hoi_cha=?, dieu_kien_hien_thi=?::jsonb WHERE ma_cau_hoi=?",
                parent, json(Map.of("gia_tri", answers)), id);
        return question(id);
    }

    @Transactional
    public void deleteQuestion(String key, String sectionId, String questionId, TaiKhoan user) {
        long template = resolveOwned(key, user);
        long id = questionIn(template, sectionId, questionId);
        act(user);
        jdbc.update("UPDATE cauhoi SET ma_cau_hoi_cha=NULL, dieu_kien_hien_thi=NULL WHERE ma_cau_hoi_cha=?", id);
        jdbc.update("DELETE FROM cauhoi WHERE ma_cau_hoi=?", id);
    }

    // ---------- trình bày ----------

    /** Cấu trúc mẫu theo mã nội bộ; nơi gọi đã kiểm tra quyền xem hồ sơ dùng mẫu này. */
    @Transactional(readOnly = true)
    public Map<String, Object> detailOf(long id, TaiKhoan user) {
        return detail(id, user);
    }

    Map<String, Object> detail(long id, TaiKhoan user) {
        var row = jdbc.queryForMap("""
                SELECT m.ma_mau, m.ma_code, m.phien_ban, m.loai_mau, m.ten_mau, m.mo_ta, m.trang_thai,
                       m.ma_nguoi_tao, n.ho_ten AS tac_gia, m.pham_vi_chia_se, m.thoi_diem_tao, m.thoi_diem_phat_hanh
                FROM maubieu m LEFT JOIN nguoi n ON n.ma_nguoi=m.ma_nguoi_tao WHERE m.ma_mau=?
                """, id);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", id);
        data.put("code_template", row.get("ma_code"));
        data.put("name", row.get("ten_mau"));
        data.put("description", row.get("mo_ta"));
        data.put("version", String.valueOf(row.get("phien_ban")));
        data.put("template_type", row.get("loai_mau"));
        data.put("status", row.get("trang_thai"));
        data.put("is_active", "DANG_DUNG".equals(row.get("trang_thai")) ? "1" : "0");
        data.put("sharing", row.get("pham_vi_chia_se"));
        data.put("author_id", row.get("ma_nguoi_tao"));
        data.put("author_name", row.get("tac_gia"));
        data.put("in_use", !"NHAP".equals(row.get("trang_thai")));
        data.put("editable", "NHAP".equals(row.get("trang_thai")) && canEdit(row, user));
        data.put("owned", canEdit(row, user));
        data.put("created_at", row.get("thoi_diem_tao"));
        data.put("published_at", row.get("thoi_diem_phat_hanh"));
        data.put("sections", jdbc.query("SELECT ma_phan FROM phanmau WHERE ma_mau=? ORDER BY thu_tu", (rs, n) -> rs.getLong(1), id)
                .stream().map(this::section).toList());
        return data;
    }

    private Map<String, Object> section(long id) {
        var row = jdbc.queryForMap("SELECT ma_phan, tieu_de, mo_ta, thu_tu FROM phanmau WHERE ma_phan=?", id);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("section_id", String.valueOf(id));
        data.put("title", row.get("tieu_de"));
        data.put("description", row.get("mo_ta"));
        data.put("order", String.valueOf(row.get("thu_tu")));
        data.put("questions", jdbc.query("SELECT ma_cau_hoi FROM cauhoi WHERE ma_phan=? ORDER BY thu_tu", (rs, n) -> rs.getLong(1), id)
                .stream().map(this::question).toList());
        return data;
    }

    private Map<String, Object> question(long id) {
        var row = jdbc.queryForMap("""
                SELECT q.ma_cau_hoi, q.ma_phan, q.ma_code, q.noi_dung, q.loai_cau_hoi, q.bat_buoc, q.thu_tu, q.don_vi,
                       q.gia_tri_nho_nhat, q.gia_tri_lon_nhat, p.ma_code AS cha, q.dieu_kien_hien_thi::text AS dieu_kien
                FROM cauhoi q LEFT JOIN cauhoi p ON p.ma_cau_hoi=q.ma_cau_hoi_cha WHERE q.ma_cau_hoi=?
                """, id);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", id);
        data.put("question_id", row.get("ma_code"));
        data.put("answer_question_id", String.valueOf(id));
        data.put("section_id", String.valueOf(row.get("ma_phan")));
        data.put("question_text", row.get("noi_dung"));
        data.put("type_question", FROM_DB.get((String) row.get("loai_cau_hoi")));
        data.put("is_required", Boolean.TRUE.equals(row.get("bat_buoc")) ? "1" : "0");
        data.put("order", String.valueOf(row.get("thu_tu")));
        data.put("unit", row.get("don_vi"));
        data.put("min_value", row.get("gia_tri_nho_nhat"));
        data.put("max_value", row.get("gia_tri_lon_nhat"));
        data.put("parent_question_id", row.get("cha"));
        data.put("show_if_answer", condition((String) row.get("dieu_kien")));
        data.put("options", jdbc.query("SELECT ma_lua_chon, ma_code, noi_dung, thu_tu FROM luachon WHERE ma_cau_hoi=? ORDER BY thu_tu",
                (rs, n) -> Map.of("id", rs.getLong(1), "option_value", rs.getString(2), "option_text", rs.getString(3),
                        "order", String.valueOf(rs.getInt(4))), id));
        return data;
    }

    private String condition(String stored) {
        if (stored == null) return null;
        try {
            return mapper.writeValueAsString(mapper.readTree(stored).path("gia_tri"));
        } catch (Exception e) {
            return null;
        }
    }

    // ---------- quyền và tra cứu ----------

    private String visibility(TaiKhoan user) {
        if (auth.isAdmin(user)) return "(m.loai_mau='PHAN_LOAI' OR (m.trang_thai='DANG_DUNG' AND m.pham_vi_chia_se='CONG_KHAI'))";
        if (auth.isDoctor(user)) return "(m.loai_mau='BENH_AN' AND (m.ma_nguoi_tao=? OR (m.trang_thai='DANG_DUNG' AND m.pham_vi_chia_se='CONG_KHAI')))";
        return "(m.loai_mau='BENH_AN' AND m.trang_thai='DANG_DUNG' AND m.pham_vi_chia_se='CONG_KHAI')";
    }

    private List<Object> scopeArgs(TaiKhoan user) {
        return auth.isDoctor(user) ? List.of(user.getNguoi().getMaNguoi()) : List.of();
    }

    private long resolve(String key, TaiKhoan user) {
        List<Object> args = new ArrayList<>(scopeArgs(user));
        String where;
        if (key != null && key.matches("[1-9][0-9]{0,17}")) {
            where = "m.ma_mau=?";
            args.add(Long.valueOf(key));
        } else if (key != null && key.matches("[A-Za-z0-9_]{1,50}")) {
            where = "m.ma_code=?";
            args.add(key.toUpperCase(Locale.ROOT));
        } else {
            throw error("1004", "Mã biểu mẫu không hợp lệ");
        }
        return jdbc.query("SELECT m.ma_mau FROM maubieu m WHERE " + visibility(user) + " AND " + where
                        + " ORDER BY (m.trang_thai='DANG_DUNG') DESC, m.phien_ban DESC LIMIT 1",
                (rs, n) -> rs.getLong(1), args.toArray()).stream().findFirst()
                .orElseThrow(() -> error("9992", "Không tìm thấy biểu mẫu"));
    }

    private long resolveOwned(String key, TaiKhoan user) {
        // Chỉ quản trị viên và bác sĩ soạn mẫu; vai trò khác bị từ chối trước khi tra mẫu.
        if (!auth.isAdmin(user) && !auth.isDoctor(user)) throw error("1009", "Không có quyền sửa biểu mẫu");
        long id = resolve(key, user);
        var row = jdbc.queryForMap("SELECT loai_mau, ma_nguoi_tao FROM maubieu WHERE ma_mau=?", id);
        if (!canEdit(row, user)) throw error("1009", "Chỉ tác giả được sửa mẫu này");
        return id;
    }

    private boolean canEdit(Map<String, Object> row, TaiKhoan user) {
        if (SCREENING.equals(row.get("loai_mau"))) return auth.isAdmin(user);
        return auth.isDoctor(user) && user.getNguoi().getMaNguoi().equals(((Number) row.get("ma_nguoi_tao")).longValue());
    }

    private long sectionIn(long template, String sectionId) {
        return jdbc.query("SELECT ma_phan FROM phanmau WHERE ma_mau=? AND ma_phan=?", (rs, n) -> rs.getLong(1),
                template, id(sectionId)).stream().findFirst().orElseThrow(() -> error("9992", "Không tìm thấy phần biểu mẫu"));
    }

    private long questionIn(long template, String sectionId, String questionId) {
        long section = sectionIn(template, sectionId);
        return jdbc.query("SELECT ma_cau_hoi FROM cauhoi WHERE ma_phan=? AND (ma_code=? OR CAST(ma_cau_hoi AS text)=?)",
                (rs, n) -> rs.getLong(1), section, questionId, questionId).stream().findFirst()
                .orElseThrow(() -> error("9992", "Không tìm thấy câu hỏi"));
    }

    private void act(TaiKhoan user) {
        actor.act(user.getNguoi().getMaNguoi());
    }

    // ---------- ghi phụ trợ ----------

    private void writeOptions(long question, String type, JsonNode options) {
        boolean choice = "CHON_MOT".equals(type) || "CHON_NHIEU".equals(type);
        if (!choice) {
            if (options.isArray() && !options.isEmpty()) throw error("1004", "Chỉ câu hỏi lựa chọn mới có danh sách lựa chọn");
            return;
        }
        if (!options.isArray() || options.isEmpty()) throw error("1002", "Câu hỏi lựa chọn cần ít nhất một lựa chọn");
        List<String> codes = new ArrayList<>();
        options.forEach(option -> codes.add(code(option.path("option_value"), "Mã lựa chọn")));
        if (codes.stream().distinct().count() != codes.size()) throw error("1004", "Mã lựa chọn bị trùng");
        jdbc.update("DELETE FROM luachon WHERE ma_cau_hoi=? AND NOT (ma_code = ANY (?))", question, codes.toArray(String[]::new));
        int order = 1;
        for (JsonNode option : options) {
            String label = option.path("option_text").asText("").strip();
            if (label.isEmpty() || label.length() > 500) throw error("1004", "Nhãn lựa chọn không hợp lệ");
            jdbc.update("""
                    INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES (?,?,?,?,?)
                    ON CONFLICT (ma_cau_hoi, ma_code) DO UPDATE SET noi_dung=EXCLUDED.noi_dung, thu_tu=EXCLUDED.thu_tu
                    """, question, type, code(option.path("option_value"), "Mã lựa chọn"), label, order++);
        }
    }

    /** Chèn vào vị trí yêu cầu (dời các dòng sau xuống) hoặc cuối danh sách; ràng buộc thứ tự là DEFERRABLE. */
    private int place(String table, String parentColumn, long parent, String orderColumn, JsonNode requested) {
        int last = jdbc.queryForObject("SELECT COALESCE(max(" + orderColumn + "), 0) FROM " + table + " WHERE " + parentColumn + "=?",
                Integer.class, parent);
        if (requested == null || requested.isNull() || requested.isMissingNode()) return last + 1;
        int order = Math.min(number(requested, "order"), last + 1);
        jdbc.update("UPDATE " + table + " SET " + orderColumn + "=" + orderColumn + "+1 WHERE " + parentColumn + "=? AND "
                + orderColumn + ">=?", parent, order);
        return order;
    }

    private String type(JsonNode value) {
        String type = TO_DB.get(value.asText(""));
        if (type == null) throw error("1004", "Kiểu câu hỏi không hợp lệ");
        return type;
    }

    private static String code(JsonNode value, String label) {
        if (value == null || value.isNull() || value.isMissingNode()) throw error("1002", "Thiếu " + label);
        if (!value.isTextual()) throw error("1003", label + " phải là chuỗi");
        String code = value.asText().strip().toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z0-9_]{1,50}")) throw error("1004", label + " chỉ gồm chữ in hoa, số và dấu gạch dưới");
        return code;
    }

    private static String sharing(JsonNode value, String fallback) {
        if (value == null || value.isNull() || value.isMissingNode()) {
            if (fallback == null) throw error("1002", "Thiếu phạm vi chia sẻ");
            return fallback;
        }
        String scope = value.asText().toUpperCase(Locale.ROOT);
        if (!scope.equals("RIENG_TU") && !scope.equals("CONG_KHAI")) throw error("1004", "Phạm vi chia sẻ không hợp lệ");
        return scope;
    }

    private static String required(JsonNode body, String field, int max) {
        String value = optional(body, field, max);
        if (value == null) throw error("1002", "Thiếu " + field);
        return value;
    }

    private static String text(JsonNode body, String field, int max) {
        return required(body, field, max);
    }

    private static String optional(JsonNode body, String field, int max) {
        JsonNode value = body.path(field);
        if (value.isNull() || value.isMissingNode()) return null;
        if (!value.isTextual()) throw error("1003", field + " phải là chuỗi");
        String clean = value.asText().strip();
        if (clean.length() > max) throw error("1004", field + " vượt quá " + max + " ký tự");
        if (clean.matches("(?is).*<\\s*/?\\s*(script|iframe|img|svg|object|embed).*")) throw error("1004", field + " không hợp lệ");
        return clean.isEmpty() ? null : clean;
    }

    private static boolean flag(JsonNode value) {
        return value.isBoolean() ? value.asBoolean() : List.of("1", "true").contains(value.asText("0"));
    }

    private static int number(JsonNode value, String field) {
        try {
            int number = Integer.parseInt(value.asText());
            if (number < 1 || number > 9999) throw new NumberFormatException();
            return number;
        } catch (NumberFormatException e) {
            throw error("1004", field + " phải là số từ 1 đến 9999");
        }
    }

    private static BigDecimal decimal(JsonNode value) {
        if (value == null || value.isNull() || value.isMissingNode() || value.asText().isBlank()) return null;
        try {
            return new BigDecimal(value.asText());
        } catch (NumberFormatException e) {
            throw error("1004", "Giá trị số không hợp lệ");
        }
    }

    private static long id(String value) {
        if (value == null || !value.matches("[1-9][0-9]{0,17}")) throw error("9992", "Không tìm thấy dữ liệu");
        return Long.parseLong(value);
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static MaydayApiException error(String code, String message) {
        return new MaydayApiException(code, message);
    }
}
