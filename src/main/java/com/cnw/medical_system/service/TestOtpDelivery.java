package com.cnw.medical_system.service;

import com.cnw.medical_system.exception.ApiContractException;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@Profile("test")
@ConditionalOnProperty(name = "mayday.test.fixtures.enabled", havingValue = "true")
@RequiredArgsConstructor
class TestOtpDelivery implements OtpDelivery {
    private final JdbcTemplate jdbc;

    @Override
    public void deliver(String phone, String code) {
        if (Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM mayday_test_hooks WHERE hook_name='otp_failure' AND enabled)
                """, Boolean.class))) {
            throw new ApiContractException(HttpStatus.SERVICE_UNAVAILABLE, "9999", "Dịch vụ gửi OTP không khả dụng");
        }
        jdbc.update("""
                INSERT INTO mayday_test_otp(phone,code) VALUES (?,?)
                ON CONFLICT (phone) DO UPDATE SET code=excluded.code
                """, phone, code);
    }

    @Override
    public Instant now() {
        long offset = jdbc.queryForObject("SELECT clock_offset_ms FROM mayday_isolated_test_target", Long.class);
        return Instant.now().plusMillis(offset);
    }
}
