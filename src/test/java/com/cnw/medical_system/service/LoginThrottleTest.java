package com.cnw.medical_system.service;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class LoginThrottleTest {
    private final LoginThrottle throttle = new LoginThrottle();
    private final Instant firstFailure = Instant.parse("2026-01-01T00:00:00Z");

    @Test
    void lockExpiresFifteenMinutesAfterTheFifthFailure() {
        long id = 10;
        for (int failure = 0; failure < 4; failure++) {
            assertFalse(throttle.recordFailure(id, firstFailure.plusSeconds(failure)));
        }
        Instant lockedAt = firstFailure.plusSeconds(5);
        assertTrue(throttle.recordFailure(id, lockedAt));
        assertTrue(throttle.isLocked(id, lockedAt.plusSeconds(899)));
        assertFalse(throttle.isLocked(id, lockedAt.plusSeconds(900)));
        assertFalse(throttle.recordFailure(id, lockedAt.plusSeconds(901)));
    }

    @Test
    void separatedFailureWindowsAndCredentialRecoveryClearAttempts() {
        long id = 10;
        for (int failure = 0; failure < 4; failure++) assertFalse(throttle.recordFailure(id, firstFailure));
        Instant later = firstFailure.plusSeconds(901);
        assertFalse(throttle.recordFailure(id, later));
        for (int failure = 0; failure < 3; failure++) assertFalse(throttle.recordFailure(id, later));
        assertTrue(throttle.recordFailure(id, later));
        assertFalse(throttle.isLocked(11, later));
        throttle.clear(id);
        assertFalse(throttle.isLocked(id, later));
    }
}
