package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.exception.ApiContractException;
import com.cnw.medical_system.service.MaydayAuthService;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

@RestController
@RequestMapping("/admin/endpoint-permissions")
public class EndpointPermissionController {
    public record Endpoint(String method, String path) {}
    public record Rule(String method, String path, Long permissionId) {}

    private final MaydayAuthService auth;
    private final JdbcTemplate jdbc;
    private final RequestMappingHandlerMapping mappings;

    public EndpointPermissionController(MaydayAuthService auth, JdbcTemplate jdbc,
            @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings) {
        this.auth = auth;
        this.jdbc = jdbc;
        this.mappings = mappings;
    }

    @GetMapping
    public ApiResponse<Map<String, Object>> read(@RequestHeader("Authorization") String token) {
        requireAdmin(token);
        return ApiResponse.success(Map.of("endpoints", endpoints(), "rules", jdbc.queryForList("""
                SELECT e.method, e.path_pattern AS path, e.permission_id
                FROM drmayday_endpoint_permissions e ORDER BY e.path_pattern, e.method
                """)));
    }

    @PutMapping
    public ApiResponse<Map<String, Object>> set(@RequestHeader("Authorization") String token, @RequestBody Rule rule) {
        requireAdmin(token);
        if (!endpoints().contains(new Endpoint(rule.method(), rule.path()))) {
            throw new ApiContractException("1004", 400, "API không hợp lệ");
        }
        if (rule.permissionId() == null) {
            jdbc.update("DELETE FROM drmayday_endpoint_permissions WHERE method=? AND path_pattern=?", rule.method(), rule.path());
        } else {
            int updated = jdbc.update("""
                    INSERT INTO drmayday_endpoint_permissions (method, path_pattern, permission_id)
                    SELECT ?, ?, ma_quyen_han FROM quyenhan WHERE ma_quyen_han=?
                    ON CONFLICT (method, path_pattern) DO UPDATE SET permission_id=EXCLUDED.permission_id
                    """, rule.method(), rule.path(), rule.permissionId());
            if (updated != 1) throw new ApiContractException("9992", 404, "Không tìm thấy quyền");
        }
        return ApiResponse.success(Map.of());
    }

    private void requireAdmin(String token) {
        if (!auth.isAdmin(auth.requireAccount(token))) throw new ApiContractException("1009", 403, "Cần quyền quản trị");
    }

    private List<Endpoint> endpoints() {
        return mappings.getHandlerMethods().keySet().stream().flatMap(info ->
                info.getPatternValues().stream().filter(EndpointPermissionController::managedPath).flatMap(path ->
                        info.getMethodsCondition().getMethods().stream().map(method -> new Endpoint(method.name(), path))))
                .distinct().sorted(Comparator.comparing(Endpoint::path).thenComparing(Endpoint::method)).toList();
    }

    public static boolean managedPath(String path) {
        return path != null && !path.startsWith("/auth") && !path.startsWith("/admin")
                && !path.startsWith("/role") && !path.startsWith("/permission")
                && !path.startsWith("/swagger") && !path.startsWith("/v3/")
                && !path.equals("/health") && !path.equals("/error");
    }
}
