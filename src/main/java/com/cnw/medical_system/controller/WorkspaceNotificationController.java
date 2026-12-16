package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.service.MaydayAuthService;
import com.cnw.medical_system.service.WorkspaceNotificationService;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/notifications")
@RequiredArgsConstructor
public class WorkspaceNotificationController {
    private final MaydayAuthService auth;
    private final WorkspaceNotificationService notifications;

    @GetMapping
    public ApiResponse<Map<String, Object>> list(@RequestHeader("Authorization") String token,
            @RequestParam(defaultValue = "1") int page, @RequestParam(name = "unread", defaultValue = "false") boolean unread) {
        return ApiResponse.success(notifications.list(person(token), page, unread));
    }

    @PatchMapping("/{id}/read")
    public ApiResponse<Void> read(@RequestHeader("Authorization") String token, @PathVariable long id) {
        notifications.read(person(token), id);
        return ApiResponse.success();
    }

    @PatchMapping("/read-all")
    public ApiResponse<Void> readAll(@RequestHeader("Authorization") String token) {
        notifications.readAll(person(token));
        return ApiResponse.success();
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> remove(@RequestHeader("Authorization") String token, @PathVariable long id) {
        notifications.remove(person(token), id);
        return ApiResponse.success();
    }

    private long person(String token) {
        return auth.requireAccount(token).getNguoi().getMaNguoi();
    }
}
