package com.cnw.medical_system.service;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class WorkspaceNotificationService {
    private final JdbcTemplate jdbc;

    public void recordEvent(long recipient, long record, String title) {
        jdbc.update("""
                INSERT INTO drmayday_notifications (person_id, record_id, title) VALUES (?, ?, ?)
                """, recipient, record, title);
    }

    public Map<String, Object> list(long recipient, int page, boolean unreadOnly) {
        int safePage = Math.max(1, Math.min(page, 100000));
        List<Map<String, Object>> items = jdbc.queryForList("""
                SELECT id, record_id, title, created_at, read_at
                FROM drmayday_notifications WHERE person_id = ? AND (NOT ? OR read_at IS NULL) ORDER BY id DESC LIMIT 21 OFFSET ?
                """, recipient, unreadOnly, (safePage - 1) * 20);
        int unread = jdbc.queryForObject("""
                SELECT count(*) FROM drmayday_notifications WHERE person_id = ? AND read_at IS NULL
                """, Integer.class, recipient);
        return Map.of("items", items.stream().limit(20).toList(), "has_next", items.size() > 20, "unread", unread);
    }

    public void read(long recipient, long id) {
        int count = jdbc.update("""
                UPDATE drmayday_notifications SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
                WHERE person_id = ? AND id = ?
                """, recipient, id);
        assertFound(count);
    }

    public void readAll(long recipient) {
        jdbc.update("UPDATE drmayday_notifications SET read_at = CURRENT_TIMESTAMP WHERE person_id = ? AND read_at IS NULL", recipient);
    }

    public void remove(long recipient, long id) {
        assertFound(jdbc.update("DELETE FROM drmayday_notifications WHERE person_id = ? AND id = ?", recipient, id));
    }

    private void assertFound(int count) {
        if (count == 0) throw new MaydayApiException("9992", "Không tìm thấy thông báo");
    }
}
