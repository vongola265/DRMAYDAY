package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.service.WorkspaceService;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RequiredArgsConstructor
@RestController
public class WorkspaceController {
    private final WorkspaceService workspace;

    @GetMapping("/health")
    public ApiResponse<Map<String, String>> health() {
        return ApiResponse.success(Map.of("status", "ok", "engine", "spring-boot"));
    }

    @GetMapping("/session")
    public ApiResponse<Map<String, Object>> session(@RequestHeader("Authorization") String authorization) {
        return ApiResponse.success(workspace.session(authorization));
    }

    @GetMapping("/workspace/patients")
    public ApiResponse<List<Map<String, Object>>> patients(@RequestHeader("Authorization") String authorization) {
        return ApiResponse.success(workspace.patients(authorization));
    }
}
