package com.cnw.medical_system.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Dùng khi demo chưa có nhà cung cấp SMS: mã chỉ ghi vào log máy chủ. Không bật ở môi trường thật. */
@Component
@ConditionalOnProperty(name = "mayday.sms.log-only", havingValue = "true")
class LogOtpDelivery implements OtpDelivery {
    private static final Logger log = LoggerFactory.getLogger(LogOtpDelivery.class);
    final java.util.Map<String, String> lastCodes = new java.util.concurrent.ConcurrentHashMap<>();

    @Override
    public void deliver(String phone, String code) {
        lastCodes.put(phone, code);
        log.info("OTP khôi phục mật khẩu cho {}: {}", phone, code);
    }
}
