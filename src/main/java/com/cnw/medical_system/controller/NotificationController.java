package com.cnw.medical_system.controller;

import static com.cnw.medical_system.controller.RecordController.id;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.service.MaydayAuthService;
import com.cnw.medical_system.service.NotificationService;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/notifications")
@RequiredArgsConstructor
public class NotificationController {
    private final MaydayAuthService auth;
    private final NotificationService notifications;

    @GetMapping
    public ApiResponse<Map<String, Object>> list(@RequestParam(defaultValue = "1") String page,
                                                 @RequestParam(defaultValue = "false") boolean unread) {
        return ApiResponse.ok(notifications.list(account(), (int) Math.min(id(page), 100000), unread));
    }

    @RequestMapping(value = {"/{id}", "/{id}/read"}, method = {RequestMethod.PUT, RequestMethod.PATCH})
    public ApiResponse<Map<String, Object>> read(@PathVariable String id) {
        notifications.read(account(), id(id));
        return ApiResponse.ok(Map.of());
    }

    @PatchMapping("/read-all")
    public ApiResponse<Map<String, Object>> readAll() {
        notifications.readAll(account());
        return ApiResponse.ok(Map.of());
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Map<String, Object>> remove(@PathVariable String id) {
        notifications.remove(account(), id(id));
        return ApiResponse.ok(Map.of());
    }

    @PostMapping("/register_token")
    public ApiResponse<Map<String, Object>> register(@RequestBody(required = false) Map<String, Object> body, HttpServletRequest request) {
        Map<String, Object> values = body == null ? Map.of() : body;
        Claims claims = (Claims) request.getAttribute("jwt_claims");
        Long session = claims == null || claims.get("sid") == null ? null : Long.valueOf(String.valueOf(claims.get("sid")));
        return ApiResponse.ok(notifications.registerDevice(account(), session,
                values.get("fcm_token") == null ? null : String.valueOf(values.get("fcm_token")),
                values.get("device_type") == null ? null : String.valueOf(values.get("device_type"))));
    }

    private long account() {
        return auth.current().getMaTaiKhoan();
    }
}
