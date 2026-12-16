package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.factory.ApiResponseFactory;
import com.cnw.medical_system.service.MaydayAuthService;
import com.cnw.medical_system.service.MaydayRecordService;
import com.cnw.medical_system.service.MaydayScreeningService;
import com.cnw.medical_system.service.MaydayAnswerService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.List;

@RestController
@RequestMapping("/medical_records")
@RequiredArgsConstructor
public class MaydayRecordController {
    private final MaydayAuthService auth;
    private final MaydayRecordService records;
    private final MaydayScreeningService screening;
    private final MaydayAnswerService answers;
    private final ApiResponseFactory apiResponseFactory;

    @PostMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> create(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> body) {
        return apiResponseFactory.success(records.create(auth.requireAccount(authorization), body));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> get(
            @PathVariable String id,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return apiResponseFactory.success(records.queueDetail(parseId(id), auth.requireAccount(authorization)));
    }

    @GetMapping("/classify-questions")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> classificationQuestions() {
        return apiResponseFactory.success(screening.list());
    }

    @PostMapping("/classify")
    public ResponseEntity<ApiResponse<Map<String, Object>>> classify(@RequestBody Map<String, Object> body) {
        return apiResponseFactory.success(screening.classify(body));
    }

    @GetMapping("/all")
    public ResponseEntity<ApiResponse<Map<String, Object>>> list(
            @RequestHeader("Authorization") String authorization,
            @RequestParam(defaultValue = "1") String page,
            @RequestParam(defaultValue = "20") String limit,
            @RequestParam(required = false) String status,
            @RequestParam(name = "patient_id", required = false) String patient,
            @RequestParam(name = "record_type", required = false) String type,
            @RequestParam(required = false) String keyword) {
        long pageNumber = parseId(page);
        long limitNumber = parseId(limit);
        if (pageNumber > Integer.MAX_VALUE || limitNumber > 100) {
            throw new com.cnw.medical_system.service.MaydayApiException("1004", "Phân trang không hợp lệ");
        }
        return apiResponseFactory.success(records.list(auth.requireAccount(authorization),
                (int) pageNumber, (int) limitNumber, status, patient == null ? null : parseId(patient), type, keyword));
    }

    @GetMapping("/{id}/summary")
    public ResponseEntity<ApiResponse<Map<String, Object>>> summary(
            @PathVariable String id, @RequestHeader("Authorization") String authorization) {
        return apiResponseFactory.success(records.summary(parseId(id), auth.requireAccount(authorization)));
    }

    @GetMapping({"/patients/{id}", "/patients/{id}/history"})
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> history(
            @PathVariable String id, @RequestHeader("Authorization") String authorization) {
        return apiResponseFactory.success(records.history(parseId(id), auth.requireAccount(authorization)));
    }

    @PostMapping("/{id}/accept")
    public ResponseEntity<ApiResponse<Map<String, Object>>> accept(
            @PathVariable String id, @RequestHeader("Authorization") String authorization) {
        return apiResponseFactory.success(records.accept(parseId(id), auth.requireAccount(authorization)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> put(
            @PathVariable String id, @RequestHeader("Authorization") String authorization,
            @RequestBody Map<String, Object> body) {
        return apiResponseFactory.success(records.finish(parseId(id), status(body), body.get("instructions"),
                auth.requireAccount(authorization)));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<ApiResponse<Map<String, Object>>> patchStatus(
            @PathVariable String id, @RequestHeader("Authorization") String authorization,
            @RequestBody Map<String, Object> body) {
        return apiResponseFactory.success(records.cancel(parseId(id), status(body), auth.requireAccount(authorization)));
    }

    private String status(Map<String, Object> body) {
        Object value = body.get("status");
        if (value == null) throw new com.cnw.medical_system.service.MaydayApiException("1002", "Thiếu status");
        if (!(value instanceof String status)) {
            throw new com.cnw.medical_system.service.MaydayApiException("1003", "status sai kiểu dữ liệu");
        }
        return status;
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> delete(
            @PathVariable String id,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        records.delete(parseId(id), auth.requireAccount(authorization));
        return apiResponseFactory.success(Map.of());
    }

    @PutMapping("/{id}/answers")
    public ResponseEntity<ApiResponse<Map<String, Object>>> saveAnswers(
            @PathVariable String id,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> body) {
        return apiResponseFactory.success(answers.saveAnswers(parseId(id), auth.requireAccount(authorization), body));
    }

    @GetMapping("/{id}/answers")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listAnswers(
            @PathVariable String id,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return apiResponseFactory.success(answers.listAnswers(parseId(id), auth.requireAccount(authorization)));
    }

    private long parseId(String value) {
        if (value == null || !value.matches("-?[0-9]+")) throw new com.cnw.medical_system.service.MaydayApiException("1003", "ID hồ sơ sai định dạng");
        try { long id = Long.parseLong(value); if (id <= 0) throw new com.cnw.medical_system.service.MaydayApiException("1004", "ID hồ sơ phải lớn hơn 0"); return id; }
        catch (NumberFormatException exception) { throw new com.cnw.medical_system.service.MaydayApiException("1004", "ID hồ sơ vượt giới hạn"); }
    }
}
