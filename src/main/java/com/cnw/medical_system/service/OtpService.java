package com.cnw.medical_system.service;

import com.cnw.medical_system.exception.ApiContractException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class OtpService {
    private static final Duration LIFETIME = Duration.ofMinutes(10);
    private static final int LIMIT = 5;
    private final SecureRandom random = new SecureRandom();
    private final ConcurrentHashMap<String, Challenge> challenges = new ConcurrentHashMap<>();
    private final ObjectProvider<OtpDelivery> deliveries;

    private record Challenge(String code, Instant expires, Instant firstRequestAt, int requests, int failures) {}

    public void send(String phone) {
        OtpDelivery delivery = deliveries.getIfAvailable();
        if (delivery == null) {
            throw new ApiContractException(HttpStatus.SERVICE_UNAVAILABLE, "9999", "Dịch vụ gửi OTP chưa được cấu hình");
        }
        Instant now = delivery.now();
        challenges.entrySet().removeIf(entry -> !now.isBefore(entry.getValue().expires()));
        challenges.compute(phone, (key, previous) -> {
            Instant first = previous == null ? now : previous.firstRequestAt();
            int requests = previous == null || !now.isBefore(first.plus(LIFETIME)) ? 0 : previous.requests();
            if (requests >= LIMIT) {
                throw new ApiContractException(HttpStatus.FORBIDDEN, "1009", "Bạn đã yêu cầu OTP quá số lần cho phép");
            }
            String code;
            do {
                code = String.valueOf(100000 + random.nextInt(900000));
            } while (previous != null && previous.code().equals(code));
            delivery.deliver(phone, code);
            return new Challenge(code, now.plus(LIFETIME), requests == 0 ? now : first, requests + 1, 0);
        });
    }

    public boolean validateOtp(String phone, String code) {
        OtpDelivery delivery = deliveries.getIfAvailable();
        Instant now = delivery == null ? Instant.now() : delivery.now();
        AtomicBoolean valid = new AtomicBoolean();
        challenges.computeIfPresent(phone, (key, previous) -> {
            if (!now.isBefore(previous.expires())) return null;
            if (previous.code().equals(code) && previous.failures() < LIMIT) {
                valid.set(true);
                return null;
            }
            return new Challenge(previous.code(), previous.expires(), previous.firstRequestAt(),
                    previous.requests(), previous.failures() + 1);
        });
        return valid.get();
    }
}
