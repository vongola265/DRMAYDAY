package com.cnw.medical_system.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MaydayScreeningService {
    private record Question(String id, String code, String text, String type, String options, boolean required) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final MasterDataStore catalog;

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list() {
        List<Map<String, Object>> output = new ArrayList<>();
        long optionId = 0;
        for (Question question : load()) {
            List<Map<String, Object>> options = new ArrayList<>();
            for (JsonNode option : parseOptions(question)) {
                options.add(Map.of("id", ++optionId, "option_text", option.path("label").asText(),
                        "option_value", option.path("value").asText()));
            }
            output.add(Map.of("question_id", question.id(), "question_text", question.text(),
                    "type_question", question.type(), "options", options, "required", question.required()));
        }
        return output;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> classify(Map<String, Object> body) {
        Object raw = body.get("answers");
        if (raw == null) throw error("1002", "Thiếu câu trả lời sàng lọc");
        if (!(raw instanceof List<?> answers)) throw error("1003", "answers phải là mảng");
        if (answers.isEmpty()) throw error("1002", "Thiếu câu trả lời sàng lọc");
        if (answers.size() > 50) throw error("1004", "Tối đa 50 câu trả lời sàng lọc");
        List<Question> questions = load();
        var selected = new HashMap<String, String>();
        for (Object answer : answers) {
            if (!(answer instanceof Map<?, ?> item)) throw error("1003", "Câu trả lời sai kiểu dữ liệu");
            var id = item.get("question_id");
            var option = item.get("option_value");
            if (id == null || option == null) throw error("1002", "Thiếu question_id hoặc option_value");
            if (!(id instanceof String questionId) || !(option instanceof String optionValue)) {
                throw error("1003", "question_id và option_value phải là chuỗi");
            }
            Question question = questions.stream().filter(q -> q.id().equals(questionId)).findFirst()
                    .orElseThrow(() -> error("9992", "Không tìm thấy câu hỏi"));
            if (selected.putIfAbsent(question.code(), optionValue) != null) {
                throw error("1004", "Câu hỏi không được trùng lặp");
            }
            boolean optionExists = false;
            for (JsonNode stored : parseOptions(question)) optionExists |= optionValue.equals(stored.path("value").asText());
            if (!optionExists) throw error("9992", "Không tìm thấy lựa chọn");
        }
        if (questions.stream().anyMatch(q -> q.required() && !selected.containsKey(q.code()))) {
            throw error("1002", "Thiếu câu trả lời bắt buộc");
        }
        String type = "OVER_6_WEEKS".equals(selected.get("SYMPTOM_DURATION_WEEKS")) ? "MAN" : "CAP";
        for (JsonNode template : catalog.list("templates")) {
            if (type.equals(template.path("record_type").asText())
                    && List.of("1", "true").contains(template.path("is_active").asText())) {
                return Map.of("template_id", template.path("id").asText(template.path("code_template").asText()),
                        "template_name", template.path("name").asText());
            }
        }
        throw error("9992", "Không tìm thấy biểu mẫu phù hợp");
    }

    private List<Question> load() {
        return jdbc.query("""
                SELECT ma_cau_hoi_sang_loc,ma_code,noi_dung_cau_hoi,loai_cau_hoi,lua_chon_json,bat_buoc
                FROM cauhoisangloc WHERE trang_thai_hoat_dong ORDER BY thu_tu_hien_thi,ma_cau_hoi_sang_loc
                """, (row, index) -> new Question(row.getString(1), row.getString(2), row.getString(3),
                row.getString(4), row.getString(5), row.getBoolean(6)));
    }

    private JsonNode parseOptions(Question question) {
        if (question.options() == null) return mapper.createArrayNode();
        try {
            return mapper.readTree(question.options());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid screening option data", e);
        }
    }

    private MaydayApiException error(String code, String message) {
        return new MaydayApiException(code, message);
    }
}
