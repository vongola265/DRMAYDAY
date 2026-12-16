package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.service.MaydayApiException;
import com.cnw.medical_system.service.MaydayAuthService;
import com.cnw.medical_system.service.MaydayRecordService;
import com.cnw.medical_system.service.ScreeningService;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Hồ sơ bệnh án và sàng lọc phân loại. */
@RestController
@RequestMapping({"/medical_records", "/medical-records"})
@RequiredArgsConstructor
public class RecordController {
    private final MaydayAuthService auth;
    private final MaydayRecordService records;
    private final ScreeningService screening;

    @PostMapping
    public ApiResponse<Map<String, Object>> create(@RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(records.create(auth.current(), body == null ? Map.of() : body));
    }

    @GetMapping("/classify-questions")
    public ApiResponse<List<Map<String, Object>>> classificationQuestions() {
        return ApiResponse.ok(screening.questions());
    }

    @PostMapping("/classify")
    public ApiResponse<Map<String, Object>> classify(@RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(screening.classify(auth.current(), body == null ? Map.of() : body));
    }

    @GetMapping("/all")
    public ApiResponse<Map<String, Object>> list(@RequestParam(defaultValue = "1") String page,
                                                 @RequestParam(defaultValue = "20") String limit,
                                                 @RequestParam(required = false) String status,
                                                 @RequestParam(name = "patient_id", required = false) String patient,
                                                 @RequestParam(name = "record_type", required = false) String type,
                                                 @RequestParam(required = false) String keyword) {
        long size = id(limit);
        if (size > 100) throw new MaydayApiException("1004", "Phân trang không hợp lệ");
        return ApiResponse.ok(records.list(auth.current(), (int) Math.min(id(page), Integer.MAX_VALUE), (int) size,
                status, patient == null ? null : id(patient), type, keyword));
    }

    @GetMapping({"/patients/{id}", "/patients/{id}/history"})
    public ApiResponse<List<Map<String, Object>>> history(@PathVariable String id) {
        return ApiResponse.ok(records.history(id(id), auth.current()));
    }

    @GetMapping("/{id}")
    public ApiResponse<Map<String, Object>> get(@PathVariable String id) {
        return ApiResponse.ok(records.queueDetail(id(id), auth.current()));
    }

    @GetMapping("/{id}/summary")
    public ApiResponse<Map<String, Object>> summary(@PathVariable String id) {
        return ApiResponse.ok(records.get(id(id), auth.current()));
    }

    @PostMapping("/{id}/accept")
    public ApiResponse<Map<String, Object>> accept(@PathVariable String id) {
        return ApiResponse.ok(records.accept(id(id), auth.current()));
    }

    /** Hoàn tất hồ sơ (status=completed) kèm ghi chú phiên cuối. */
    @PutMapping("/{id}")
    public ApiResponse<Map<String, Object>> finish(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> values = body == null ? Map.of() : body;
        Object status = values.get("status");
        if ("cancelled".equals(status)) return ApiResponse.ok(records.cancel(id(id), "cancelled", auth.current()));
        if (status != null && !"completed".equals(status)) throw new MaydayApiException("1004", "status không hợp lệ");
        return ApiResponse.ok(records.complete(id(id), auth.current(), values));
    }

    @PatchMapping("/{id}/status")
    public ApiResponse<Map<String, Object>> status(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        Object status = body == null ? null : body.get("status");
        if (status == null) throw new MaydayApiException("1002", "Thiếu status");
        if (!(status instanceof String value)) throw new MaydayApiException("1003", "status sai kiểu dữ liệu");
        return ApiResponse.ok(records.cancel(id(id), value, auth.current()));
    }

    /** Hồ sơ y tế không xóa cứng: DELETE chuyển hồ sơ sang trạng thái đã hủy. */
    @DeleteMapping("/{id}")
    public ApiResponse<Map<String, Object>> delete(@PathVariable String id) {
        records.cancel(id(id), "cancelled", auth.current());
        return ApiResponse.ok(Map.of());
    }

    @GetMapping("/{id}/form")
    public ApiResponse<Map<String, Object>> form(@PathVariable String id) {
        return ApiResponse.ok(records.form(id(id), auth.current()));
    }

    @GetMapping("/{id}/answers")
    public ApiResponse<List<Map<String, Object>>> answers(@PathVariable String id) {
        return ApiResponse.ok(records.listAnswers(id(id), auth.current()));
    }

    @PutMapping("/{id}/answers")
    public ApiResponse<Map<String, Object>> saveAnswers(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
        return ApiResponse.ok(records.saveAnswers(id(id), auth.current(), body == null ? Map.of() : body));
    }

    static long id(String value) {
        if (value == null || !value.matches("-?[0-9]{1,18}")) throw new MaydayApiException("1003", "ID sai định dạng");
        long id = Long.parseLong(value);
        if (id <= 0) throw new MaydayApiException("1004", "ID phải lớn hơn 0");
        return id;
    }
}
