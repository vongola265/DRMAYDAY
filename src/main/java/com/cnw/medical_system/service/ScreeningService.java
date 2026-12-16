package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sàng lọc phân loại mề đay cấp/mạn bằng bộ câu hỏi PHAN_LOAI đang dùng (quản trị viên soạn).
 * Quy tắc DRMAYDAY_R1: gợi ý MAN khi bệnh kéo dài từ 6 tuần (câu số về tuần) hoặc chọn lựa chọn đánh dấu mạn tính.
 */
@Service
@RequiredArgsConstructor
public class ScreeningService {
    public static final String RULE = "DRMAYDAY_R1";
    private static final Pattern WEEKS = Pattern.compile(".*(TUAN|WEEK).*");
    private static final Pattern CHRONIC = Pattern.compile("(^|.*_)(MAN|MAN_TINH|TREN_6_TUAN|TU_6_TUAN|CHRONIC)(_.*|$)");

    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    private final DbActor actor;
    private final ObjectMapper mapper;

    @Transactional(readOnly = true)
    public List<Map<String, Object>> questions() {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT q.ma_cau_hoi, q.ma_code, q.noi_dung, q.loai_cau_hoi, q.bat_buoc, q.don_vi,
                       row_number() OVER (ORDER BY p.thu_tu, q.thu_tu) AS display_order
                FROM maubieu m JOIN phanmau p ON p.ma_mau=m.ma_mau JOIN cauhoi q ON q.ma_phan=p.ma_phan
                WHERE m.loai_mau='PHAN_LOAI' AND m.trang_thai='DANG_DUNG'
                ORDER BY p.thu_tu, q.thu_tu
                """);
        if (rows.isEmpty()) throw new MaydayApiException("9992", "Chưa có bộ câu hỏi phân loại đang dùng; quản trị viên cần phát hành một bộ");
        List<Map<String, Object>> questions = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> question = new LinkedHashMap<>();
            question.put("question_code", row.get("ma_code"));
            question.put("question_id", row.get("ma_code"));
            question.put("question_text", row.get("noi_dung"));
            question.put("type", row.get("loai_cau_hoi"));
            question.put("type_question", row.get("loai_cau_hoi"));
            question.put("unit", row.get("don_vi"));
            question.put("is_required", row.get("bat_buoc"));
            question.put("display_order", ((Number) row.get("display_order")).intValue());
            question.put("options", jdbc.query("SELECT ma_lua_chon, ma_code, noi_dung FROM luachon WHERE ma_cau_hoi=? ORDER BY thu_tu",
                    (rs, n) -> Map.of("id", rs.getLong(1), "value", rs.getString(2), "option_value", rs.getString(2),
                            "label", rs.getString(3), "option_text", rs.getString(3)), row.get("ma_cau_hoi")));
            questions.add(question);
        }
        return questions;
    }

    /** Tạo phiếu phân loại, lưu câu trả lời, nộp kèm gợi ý CAP/MAN. Bác sĩ chốt khi tiếp nhận hồ sơ. */
    @Transactional
    public Map<String, Object> classify(TaiKhoan user, Map<String, Object> body) {
        long patient;
        if (auth.isPatient(user)) {
            patient = user.getNguoi().getMaNguoi();
        } else if (auth.isDoctor(user) || auth.isNurse(user)) {
            if (!(body.get("patient_id") instanceof Number number) || number.longValue() <= 0) {
                throw new MaydayApiException("1002", "Thiếu patient_id");
            }
            patient = number.longValue();
        } else {
            throw new MaydayApiException("1009", "Chỉ bệnh nhân, bác sĩ hoặc điều dưỡng được làm sàng lọc");
        }
        Integer exists = jdbc.queryForObject("SELECT count(*) FROM benhnhan WHERE ma_benh_nhan=?", Integer.class, patient);
        if (exists == null || exists == 0) throw new MaydayApiException("9992", "Không tìm thấy bệnh nhân");

        Map<String, String> types = new LinkedHashMap<>();
        jdbc.query("""
                SELECT q.ma_code, q.loai_cau_hoi FROM maubieu m JOIN cauhoi q ON q.ma_mau=m.ma_mau
                WHERE m.loai_mau='PHAN_LOAI' AND m.trang_thai='DANG_DUNG'
                """, rs -> { types.put(rs.getString(1), rs.getString(2)); });
        if (types.isEmpty()) throw new MaydayApiException("9992", "Chưa có bộ câu hỏi phân loại đang dùng");

        Map<String, Object> values = new LinkedHashMap<>();
        for (Map.Entry<String, Object> answer : answers(body.get("answers")).entrySet()) {
            String type = types.get(answer.getKey());
            if (type == null) throw new MaydayApiException("1004", "Câu hỏi " + answer.getKey() + " không thuộc bộ phân loại");
            Object value = convert(type, answer.getValue());
            if (value != null) values.put(answer.getKey(), value);
        }
        String result = suggest(types, values);
        actor.act(user.getNguoi().getMaNguoi());
        Long form = jdbc.queryForObject("SELECT fn_tao_phieu_phan_loai(?, ?)", Long.class, patient, user.getNguoi().getMaNguoi());
        jdbc.queryForObject("SELECT fn_luu_cau_tra_loi(?, ?::jsonb)", Integer.class, form, json(values));
        jdbc.queryForObject("SELECT fn_nop_phieu_phan_loai(?, ?, ?)::text", String.class, form, result, RULE);
        return Map.of("classify_id", form, "classified_type", result, "patient_id", patient,
                "classification_note", "MAN".equals(result)
                        ? "Gợi ý mề đay mạn tính; bác sĩ sẽ xác nhận khi tiếp nhận."
                        : "Gợi ý mề đay cấp tính; bác sĩ sẽ xác nhận khi tiếp nhận.");
    }

    private static String suggest(Map<String, String> types, Map<String, Object> values) {
        for (Map.Entry<String, Object> entry : values.entrySet()) {
            String type = types.get(entry.getKey());
            Object value = entry.getValue();
            if ("SO".equals(type) && WEEKS.matcher(entry.getKey()).matches() && ((BigDecimal) value).compareTo(BigDecimal.valueOf(6)) >= 0) return "MAN";
            if (value instanceof String code && ("CHON_MOT".equals(type)) && CHRONIC.matcher(code).matches()) return "MAN";
            if (value instanceof List<?> codes && codes.stream().anyMatch(code -> CHRONIC.matcher(String.valueOf(code)).matches())) return "MAN";
        }
        return "CAP";
    }

    /**
     * Nhận [{question_code, answer_value}] (giao diện), [{question_id, option_value}] (API tài liệu lớp)
     * hoặc {MA_CAU_HOI: giá trị}.
     */
    private static Map<String, Object> answers(Object raw) {
        Map<String, Object> answers = new LinkedHashMap<>();
        if (raw instanceof List<?> list) {
            if (list.size() > 50) throw new MaydayApiException("1004", "Quá nhiều câu trả lời");
            for (Object item : list) {
                if (!(item instanceof Map<?, ?> answer)) throw new MaydayApiException("1003", "Câu trả lời sàng lọc không hợp lệ");
                boolean byCode = answer.containsKey("question_code");
                Object code = byCode ? answer.get("question_code") : answer.get("question_id");
                Object value = byCode ? answer.get("answer_value") : answer.get("option_value");
                // option_value là mã lựa chọn (chuỗi); answer_value nhận mọi kiểu theo loại câu hỏi.
                if (!(code instanceof String text) || text.isBlank() || !byCode && !(value instanceof String)) {
                    throw new MaydayApiException("1003", "Câu trả lời sàng lọc không hợp lệ");
                }
                if (answers.put(text, value) != null) throw new MaydayApiException("1004", "Trùng câu hỏi " + text);
            }
        } else if (raw instanceof Map<?, ?> map) {
            map.forEach((key, value) -> answers.put(String.valueOf(key), value));
        } else {
            throw new MaydayApiException("1002", "Thiếu answers");
        }
        if (answers.isEmpty()) throw new MaydayApiException("1002", "Thiếu answers");
        return answers;
    }

    private static Object convert(String type, Object value) {
        if (value == null || value instanceof String text && text.isBlank()) return null;
        String text = String.valueOf(value).strip();
        return switch (type) {
            case "SO" -> {
                try {
                    yield new BigDecimal(text);
                } catch (NumberFormatException e) {
                    throw new MaydayApiException("1004", "Câu trả lời phải là số");
                }
            }
            case "CO_KHONG" -> value instanceof Boolean flag ? flag : List.of("true", "1", "CO", "co", "có").contains(text);
            case "CHON_NHIEU" -> value instanceof List<?> list ? list.stream().map(String::valueOf).toList()
                    : List.of(text.split("\\s*,\\s*"));
            default -> text;
        };
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
