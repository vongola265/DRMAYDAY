package com.cnw.medical_system.service;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import javax.crypto.SecretKey;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class JwtCredentials {
    private final SecretKey signingKey;

    public JwtCredentials(@Value("${MAYDAY_JWT_SECRET:}") String secret) {
        if (secret.isBlank()) {
            LoggerFactory.getLogger(JwtCredentials.class)
                    .warn("MAYDAY_JWT_SECRET chưa được đặt: token sẽ mất hiệu lực mỗi lần khởi động lại");
            signingKey = Jwts.SIG.HS256.key().build();
        } else {
            signingKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        }
    }

    public SecretKey signingKey() {
        return signingKey;
    }
}
