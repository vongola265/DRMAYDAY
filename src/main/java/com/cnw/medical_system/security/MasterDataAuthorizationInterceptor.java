package com.cnw.medical_system.security;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

@Component
@RequiredArgsConstructor
public class MasterDataAuthorizationInterceptor implements HandlerInterceptor {
    private final ObjectMapper mapper;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        if ("GET".equals(request.getMethod()) || "HEAD".equals(request.getMethod()) || request.isUserInRole("admin")) {
            return true;
        }
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json;charset=UTF-8");
        mapper.writeValue(response.getWriter(), new ApiResponse<>("1009", "Không có quyền thực hiện thao tác này", null));
        return false;
    }
}
