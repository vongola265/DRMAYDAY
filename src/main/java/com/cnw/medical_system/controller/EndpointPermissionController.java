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
                SELECT split_part(substr(ten_quyen_han, 5), ' ', 1) AS method,
                       substr(ten_quyen_han, 6 + length(split_part(substr(ten_quyen_han, 5), ' ', 1))) AS path,
                       CAST(mo_ta AS bigint) AS permission_id
                FROM quyenhan WHERE nhom_quyen=? ORDER BY ten_quyen_han
                """, RULE_GROUP)));
    }

    @PutMapping
    public ApiResponse<Map<String, Object>> set(@RequestHeader("Authorization") String token, @RequestBody Rule rule) {
        requireAdmin(token);
        if (!endpoints().contains(new Endpoint(rule.method(), rule.path()))) {
            throw new ApiContractException("1004", 400, "API không hợp lệ");
        }
        String name = ruleName(rule.method(), rule.path());
        if (name.length() > 100) throw new ApiContractException("1004", 400, "Đường dẫn API quá dài");
        if (rule.permissionId() == null) {
            jdbc.update("DELETE FROM quyenhan WHERE nhom_quyen=? AND ten_quyen_han=?", RULE_GROUP, name);
        } else {
            boolean exists = Boolean.TRUE.equals(jdbc.queryForObject(
                    "SELECT EXISTS(SELECT 1 FROM quyenhan WHERE ma_quyen_han=? AND nhom_quyen IS DISTINCT FROM ?)",
                    Boolean.class, rule.permissionId(), RULE_GROUP));
            if (!exists) throw new ApiContractException("9992", 404, "Không tìm thấy quyền");
            jdbc.update("""
                    INSERT INTO quyenhan (ten_quyen_han, nhom_quyen, mo_ta) VALUES (?, ?, ?)
                    ON CONFLICT (ten_quyen_han) DO UPDATE SET mo_ta=EXCLUDED.mo_ta
                    """, name, RULE_GROUP, rule.permissionId().toString());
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

    /** Quy tắc API lưu thành một dòng quyenhan: tên "API:METHOD /path", mô tả là mã quyền cần có. */
    public static final String RULE_GROUP = "API_ENDPOINT";

    public static String ruleName(String method, String path) {
        return "API:" + method + " " + path;
    }

    public static boolean managedPath(String path) {
        return path != null && !path.startsWith("/auth") && !path.startsWith("/admin")
                && !path.startsWith("/role") && !path.startsWith("/permission")
                && !path.startsWith("/swagger") && !path.startsWith("/v3/")
                && !path.equals("/health") && !path.equals("/error");
    }
}
