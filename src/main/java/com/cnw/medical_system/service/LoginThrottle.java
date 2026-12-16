package com.cnw.medical_system.service;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;

final class LoginThrottle {
    private static final int LIMIT = 5;
    private static final Duration WINDOW = Duration.ofMinutes(15);
    private final ConcurrentHashMap<Long, Attempts> entries = new ConcurrentHashMap<>();

    private record Attempts(int failures, Instant expires) {}

    boolean isLocked(long accountId, Instant now) {
        var attempts = entries.computeIfPresent(accountId, (id, previous) ->
                now.isBefore(previous.expires()) ? previous : null);
        return attempts != null && attempts.failures() >= LIMIT;
    }

    boolean recordFailure(long accountId, Instant now) {
        entries.entrySet().removeIf(entry -> !now.isBefore(entry.getValue().expires()));
        var attempts = entries.compute(accountId, (id, previous) -> {
            if (previous == null || !now.isBefore(previous.expires())) return new Attempts(1, now.plus(WINDOW));
            if (previous.failures() >= LIMIT) return previous;
            int failures = previous.failures() + 1;
            return new Attempts(failures, failures == LIMIT ? now.plus(WINDOW) : previous.expires());
        });
        return attempts.failures() >= LIMIT;
    }

    void clear(long accountId) {
        entries.remove(accountId);
    }
}
