package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.entity.TaiKhoan;
import com.cnw.medical_system.service.MaydayApiException;
import com.cnw.medical_system.service.MaydayAuthService;
import com.cnw.medical_system.service.TemplateService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

/** Biểu mẫu động: bác sĩ soạn mẫu bệnh án, quản trị viên soạn bộ câu hỏi phân loại. */
@RestController
@RequestMapping("/templates")
@RequiredArgsConstructor
public class TemplateController {
    private final TemplateService templates;
    private final MaydayAuthService auth;
    private final JdbcTemplate jdbc;

    @GetMapping({"", "/all"})
    public Map<String, Object> list(@RequestParam(name = "type", required = false) String type,
                                    @RequestParam(name = "page", defaultValue = "1") int page,
                                    @RequestParam(name = "limit", defaultValue = "100") int limit) {
        Map<String, Object> data = templates.list(user(), type, page, limit);
        return Map.of("code", "1000", "message", "OK", "data", data.get("items"), "total", data.get("total"));
    }

    @GetMapping("/{key}")
    public ApiResponse<Map<String, Object>> get(@PathVariable String key) {
        return ApiResponse.ok(templates.get(key, user()));
    }

    @PostMapping
    public ApiResponse<Map<String, Object>> create(@RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.create(user(), body(body)));
    }

    @PutMapping("/{key}")
    public ApiResponse<Map<String, Object>> update(@PathVariable String key, @RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.update(key, user(), body(body)));
    }

    @PostMapping("/{key}/copy")
    public ApiResponse<Map<String, Object>> copy(@PathVariable String key, @RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.copy(key, user(), body));
    }

    @DeleteMapping("/{key}")
    public ApiResponse<Map<String, Object>> delete(@PathVariable String key) {
        templates.delete(key, user());
        return ApiResponse.ok(Map.of());
    }

    @PostMapping("/{key}/sections")
    public ApiResponse<Map<String, Object>> addSection(@PathVariable String key, @RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.addSection(key, user(), body(body)));
    }

    @PutMapping("/{key}/sections/{section}")
    public ApiResponse<Map<String, Object>> updateSection(@PathVariable String key, @PathVariable String section,
                                                          @RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.updateSection(key, section, user(), body(body)));
    }

    @DeleteMapping("/{key}/sections/{section}")
    public ApiResponse<Map<String, Object>> deleteSection(@PathVariable String key, @PathVariable String section) {
        templates.deleteSection(key, section, user());
        return ApiResponse.ok(Map.of());
    }

    @PostMapping("/{key}/sections/{section}/questions")
    public ApiResponse<Map<String, Object>> addQuestion(@PathVariable String key, @PathVariable String section,
                                                        @RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.addQuestion(key, section, user(), body(body)));
    }

    @RequestMapping(value = {"/{key}/sections/{section}/questions/{question}", "/{key}/sections/{section}/questions/{question}/type"},
            method = {RequestMethod.PUT, RequestMethod.PATCH})
    public ApiResponse<Map<String, Object>> updateQuestion(@PathVariable String key, @PathVariable String section,
                                                           @PathVariable String question, @RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.updateQuestion(key, section, question, user(), body(body)));
    }

    @PatchMapping("/{key}/sections/{section}/questions/{question}/condition")
    public ApiResponse<Map<String, Object>> condition(@PathVariable String key, @PathVariable String section,
                                                      @PathVariable String question, @RequestBody(required = false) ObjectNode body) {
        return ApiResponse.ok(templates.setCondition(key, section, question, user(), body(body)));
    }

    @DeleteMapping("/{key}/sections/{section}/questions/{question}")
    public ApiResponse<Map<String, Object>> deleteQuestion(@PathVariable String key, @PathVariable String section,
                                                           @PathVariable String question) {
        templates.deleteQuestion(key, section, question, user());
        return ApiResponse.ok(Map.of());
    }

    // Đường dẫn rút gọn theo mã phần/câu hỏi (bộ kiểm thử của lớp dùng dạng này).

    @PutMapping("/sections/{section}")
    public ApiResponse<Map<String, Object>> updateSectionById(@PathVariable String section, @RequestBody(required = false) ObjectNode body) {
        return updateSection(templateOfSection(section), section, body);
    }

    @DeleteMapping("/sections/{section}")
    public ApiResponse<Map<String, Object>> deleteSectionById(@PathVariable String section) {
        return deleteSection(templateOfSection(section), section);
    }

    @PostMapping("/sections/{section}/questions")
    public ApiResponse<Map<String, Object>> addQuestionBySection(@PathVariable String section, @RequestBody(required = false) ObjectNode body) {
        return addQuestion(templateOfSection(section), section, body);
    }

    @PutMapping("/questions/{question}")
    public ApiResponse<Map<String, Object>> updateQuestionById(@PathVariable String question, @RequestBody(required = false) ObjectNode body) {
        String[] owner = ownerOfQuestion(question);
        return updateQuestion(owner[0], owner[1], owner[2], body);
    }

    @DeleteMapping("/questions/{question}")
    public ApiResponse<Map<String, Object>> deleteQuestionById(@PathVariable String question) {
        String[] owner = ownerOfQuestion(question);
        return deleteQuestion(owner[0], owner[1], owner[2]);
    }

    private String templateOfSection(String section) {
        if (!section.matches("[1-9][0-9]{0,17}")) throw new MaydayApiException("9992", "Không tìm thấy phần biểu mẫu");
        List<Long> rows = jdbc.query("SELECT ma_mau FROM phanmau WHERE ma_phan=?", (rs, n) -> rs.getLong(1), Long.parseLong(section));
        if (rows.isEmpty()) throw new MaydayApiException("9992", "Không tìm thấy phần biểu mẫu");
        return String.valueOf(rows.get(0));
    }

    private String[] ownerOfQuestion(String question) {
        if (!question.matches("[1-9][0-9]{0,17}")) throw new MaydayApiException("9992", "Không tìm thấy câu hỏi");
        List<String[]> rows = jdbc.query("SELECT ma_mau, ma_phan FROM cauhoi WHERE ma_cau_hoi=?",
                (rs, n) -> new String[]{rs.getString(1), rs.getString(2), question}, Long.parseLong(question));
        if (rows.isEmpty()) throw new MaydayApiException("9992", "Không tìm thấy câu hỏi");
        return rows.get(0);
    }

    private TaiKhoan user() {
        return auth.current();
    }

    private static JsonNode body(ObjectNode body) {
        if (body == null || body.isEmpty()) throw new MaydayApiException("1002", "Thiếu nội dung yêu cầu");
        return body;
    }
}
