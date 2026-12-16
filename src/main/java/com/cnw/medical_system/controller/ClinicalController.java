package com.cnw.medical_system.controller;

import static com.cnw.medical_system.controller.RecordController.id;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.service.CareOrderService;
import com.cnw.medical_system.service.MaydayApiException;
import com.cnw.medical_system.service.MaydayAuthService;
import com.cnw.medical_system.service.MaydayRecordService;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Khám lâm sàng, đơn thuốc và cận lâm sàng của một hồ sơ. */
@RestController
@RequiredArgsConstructor
public class ClinicalController {
    private final MaydayAuthService auth;
    private final MaydayRecordService records;
    private final CareOrderService orders;

    @GetMapping("/workspace/records/{id}/clinical")
    public ApiResponse<Map<String, Object>> clinical(@PathVariable String id) {
        return ApiResponse.ok(orders.clinical(id(id), auth.current()));
    }

    @PutMapping("/workspace/records/{id}/examination")
    public ApiResponse<Map<String, Object>> examine(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(records.examine(id(id), auth.current(), body(body)));
    }

    @PostMapping("/workspace/records/{id}/visits")
    public ApiResponse<Map<String, Object>> followUp(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(records.followUp(id(id), auth.current(), body(body)));
    }

    @PostMapping("/workspace/records/{id}/complete")
    public ApiResponse<Map<String, Object>> complete(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(records.complete(id(id), auth.current(), body == null ? Map.of() : body));
    }

    @PostMapping("/workspace/records/{id}/prescriptions")
    public ApiResponse<Map<String, Object>> prescribe(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(orders.prescribe(id(id), auth.current(), body(body)));
    }

    @GetMapping("/workspace/records/{id}/lab-catalog")
    public ApiResponse<List<Map<String, Object>>> catalog(@PathVariable String id) {
        return ApiResponse.ok(orders.catalog(id(id), auth.current()));
    }

    @GetMapping("/workspace/records/{id}/lab-requests")
    public ApiResponse<List<Map<String, Object>>> labRequests(@PathVariable String id) {
        return ApiResponse.ok(orders.labRequests(id(id), auth.current()));
    }

    @PostMapping("/workspace/records/{id}/lab-requests")
    public ApiResponse<Map<String, Object>> requestLab(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(orders.requestLab(id(id), auth.current(), body(body)));
    }

    @PostMapping("/workspace/records/{id}/labs")
    public ApiResponse<Map<String, Object>> addResult(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(orders.addResult(id(id), auth.current(), body(body)));
    }

    // Đường dẫn theo đặc tả tuần 10: hồ sơ nằm trong thân yêu cầu.

    @PostMapping("/prescriptions")
    public ApiResponse<Map<String, Object>> prescription(@RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(orders.prescribe(record(body), auth.current(), body));
    }

    @PostMapping("/lab-requests")
    public ApiResponse<Map<String, Object>> labRequest(@RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(orders.requestLab(record(body), auth.current(), body));
    }

    @GetMapping("/lab-results/{recordId}")
    public ApiResponse<List<Map<String, Object>>> labResults(@PathVariable String recordId) {
        return ApiResponse.ok(orders.results(id(recordId), auth.current()));
    }

    private static Map<String, Object> body(Map<String, Object> body) {
        if (body == null || body.isEmpty()) throw new MaydayApiException("1002", "Thiếu nội dung yêu cầu");
        return body;
    }

    private static long record(Map<String, Object> body) {
        Object value = body(body).get("medical_record_id");
        if (value == null) throw new MaydayApiException("1002", "Thiếu medical_record_id");
        if (!(value instanceof Integer || value instanceof Long)) throw new MaydayApiException("1003", "medical_record_id phải là số nguyên");
        return id(String.valueOf(value));
    }
}
