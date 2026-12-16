package com.cnw.medical_system.service;

import java.time.Instant;

public interface OtpDelivery {
    void deliver(String phone, String code);

    default Instant now() {
        return Instant.now();
    }
}
