package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class JwtCredentials {
    private final SecretKey signingKey;

    public JwtCredentials(@Value("${MAYDAY_JWT_SECRET:}") String secret) {
        signingKey = secret.isBlank()
                ? Jwts.SIG.HS256.key().build()
                : Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    public SecretKey signingKey() {
        return signingKey;
    }

    public String version(TaiKhoan account) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(account.getMatKhauMaHoa().getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
