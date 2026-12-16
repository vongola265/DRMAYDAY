package com.cnw.medical_system.security;

import com.cnw.medical_system.controller.EndpointPermissionController;
import com.cnw.medical_system.dto.response.ApiResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import com.cnw.medical_system.service.MaydayAuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

@Component
@RequiredArgsConstructor
public class EndpointPermissionInterceptor implements HandlerInterceptor {
    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    private final ObjectMapper mapper;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        String path = (String) request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        String token = request.getHeader("Authorization");
        if (token == null || !EndpointPermissionController.managedPath(path)) return true;
        String method = "HEAD".equals(request.getMethod()) ? "GET" : request.getMethod();
        var rules = jdbc.queryForList("SELECT CAST(mo_ta AS bigint) FROM quyenhan WHERE nhom_quyen=? AND ten_quyen_han=?",
                Long.class, EndpointPermissionController.RULE_GROUP, EndpointPermissionController.ruleName(method, path));
        if (rules.isEmpty()) return true;
        var actor = auth.requireAccount(token);
        boolean allowed = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM vaitroquyenhan
                    WHERE ma_vai_tro=? AND ma_quyen_han=?)
                """, Boolean.class, actor.getVaiTro().getMaVaiTro(), rules.getFirst()));
        if (allowed) return true;
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json;charset=UTF-8");
        mapper.writeValue(response.getWriter(), new ApiResponse<>("1009", "Vai trò chưa được cấp quyền cho API này", null));
        return false;
    }
}
