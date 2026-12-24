package com.cnw.medical_system.config;

import com.cnw.medical_system.repository.TaiKhoanRepository;
import com.cnw.medical_system.service.JwtCredentials;
import com.cnw.medical_system.service.SessionService;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Xác thực JWT và kiểm tra phiên tương ứng trong phiendangnhap (đăng xuất, đổi mật khẩu, khóa tài khoản đều thu hồi phiên). */
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {
    private final JwtCredentials jwtCredentials;
    private final SessionService sessions;
    private final TaiKhoanRepository accounts;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ") && SecurityContextHolder.getContext().getAuthentication() == null) {
            Claims claims;
            try {
                claims = Jwts.parser().verifyWith(jwtCredentials.signingKey()).build()
                        .parseSignedClaims(header.substring(7)).getPayload();
            } catch (JwtException | IllegalArgumentException e) {
                claims = null;
            }
            Long sessionId = claims == null ? null : claims.get("sid", Long.class);
            var session = sessionId == null ? null : sessions.find(sessionId).orElse(null);
            if (session != null && session.username().equals(claims.getSubject())) {
                if (!session.enabled()) {
                    reject(response, HttpServletResponse.SC_FORBIDDEN, "1009", "Tài khoản hiện đang bị khóa");
                    return;
                }
                if (!session.revoked()) {
                    var auth = new UsernamePasswordAuthenticationToken(session.username(), null,
                            List.of(new SimpleGrantedAuthority("ROLE_" + session.role())));
                    SecurityContextHolder.getContext().setAuthentication(auth);
                    request.setAttribute("jwt_claims", claims);
                    accounts.findById(session.accountId()).ifPresent(account -> request.setAttribute("jwt_account", account));
                }
            }
        }
        chain.doFilter(request, response);
    }

    private static void reject(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"code\":\"" + code + "\",\"message\":\"" + message + "\"}");
    }
}
