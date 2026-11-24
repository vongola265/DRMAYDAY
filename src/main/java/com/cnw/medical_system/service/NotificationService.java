package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.request.RegisterDeviceTokenRequest;
import com.cnw.medical_system.dto.response.NotificationResponse;
import com.cnw.medical_system.entity.Notification;
import com.cnw.medical_system.entity.TaiKhoan;
import com.cnw.medical_system.entity.UserFcmToken;
import com.cnw.medical_system.exception.BusinessException;
import com.cnw.medical_system.repository.NotificationRepository;
import com.cnw.medical_system.repository.TaiKhoanRepository;
import com.cnw.medical_system.repository.UserFcmTokenRepository;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class NotificationService {

    TaiKhoanRepository taiKhoanRepository;
    UserFcmTokenRepository userFcmTokenRepository;
    NotificationRepository notificationRepository;

    private TaiKhoan getCurrentAccount() {
        String username = SecurityContextHolder.getContext().getAuthentication().getName();
        return taiKhoanRepository.findByTenDangNhap(username)
                .orElseThrow(() -> new BusinessException("9992", "Không tìm thấy thông tin tài khoản"));
    }

    /**
     * API 7 (token01): Lưu FCM Device Token để nhận Push Notification
     */
    @Transactional
    public Map<String, String> registerDeviceToken(RegisterDeviceTokenRequest request) {
        TaiKhoan currentAccount = getCurrentAccount();

        UserFcmToken tokenEntity = userFcmTokenRepository
                .findByTaiKhoan_MaTaiKhoanAndFcmToken(currentAccount.getMaTaiKhoan(), request.getFcmToken().trim())
                .map(existing -> {
                    if (request.getDeviceType() != null) {
                        existing.setDeviceType(request.getDeviceType());
                    }
                    return existing;
                })
                .orElseGet(() -> UserFcmToken.builder()
                        .taiKhoan(currentAccount)
                        .fcmToken(request.getFcmToken().trim())
                        .deviceType(request.getDeviceType())
                        .build());

        UserFcmToken saved = userFcmTokenRepository.save(tokenEntity);
        return Map.of(
                "id", String.valueOf(saved.getId()),
                "user_id", String.valueOf(currentAccount.getMaTaiKhoan()),
                "fcm_token", saved.getFcmToken()
        );
    }

    /**
     * API 8 (notif01): Lấy danh sách thông báo của người dùng hiện tại
     */
    @Transactional(readOnly = true)
    public List<NotificationResponse> getMyNotifications() {
        TaiKhoan currentAccount = getCurrentAccount();
        return notificationRepository.findByTaiKhoan_MaTaiKhoanOrderByCreatedAtDesc(currentAccount.getMaTaiKhoan())
                .stream()
                .map(this::toResponse)
                .toList();
    }

    /**
     * API 9 (notif02): Đánh dấu 1 thông báo đã đọc
     */
    @Transactional
    public NotificationResponse markAsRead(Long notificationId) {
        TaiKhoan currentAccount = getCurrentAccount();
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new BusinessException("9992", "Thông báo không tồn tại"));

        if (!notification.getTaiKhoan().getMaTaiKhoan().equals(currentAccount.getMaTaiKhoan())) {
            throw new BusinessException("1009", "Bạn không có quyền thao tác trên thông báo của người dùng khác");
        }

        notification.setIsRead(true);
        Notification saved = notificationRepository.save(notification);
        return toResponse(saved);
    }

    /**
     * API 10: Đánh dấu toàn bộ thông báo của user hiện tại đã đọc
     */
    @Transactional
    public Map<String, String> markAllAsRead() {
        TaiKhoan currentAccount = getCurrentAccount();
        int updatedCount = notificationRepository.markAllAsReadByTaiKhoan(currentAccount.getMaTaiKhoan());
        return Map.of("updated_count", String.valueOf(updatedCount));
    }

    /**
     * API 11 (notif04): Xóa 1 thông báo của user hiện tại
     */
    @Transactional
    public void deleteNotification(Long notificationId) {
        TaiKhoan currentAccount = getCurrentAccount();
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new BusinessException("9992", "Thông báo không tồn tại"));

        if (!notification.getTaiKhoan().getMaTaiKhoan().equals(currentAccount.getMaTaiKhoan())) {
            throw new BusinessException("1009", "Bạn không có quyền xóa thông báo của người dùng khác");
        }

        notificationRepository.delete(notification);
    }

    /**
     * Helper nội bộ để các service lâm sàng tạo thông báo cho bệnh nhân
     */
    @Transactional
    public void createNotificationForUser(Long maNguoi, String title, String body, String type, Long referenceId) {
        taiKhoanRepository.findAll().stream()
                .filter(tk -> tk.getNguoi() != null && tk.getNguoi().getMaNguoi().equals(maNguoi))
                .findFirst()
                .ifPresent(tk -> {
                    Notification notif = Notification.builder()
                            .taiKhoan(tk)
                            .title(title)
                            .body(body)
                            .type(type)
                            .referenceId(referenceId)
                            .isRead(false)
                            .build();
                    notificationRepository.save(notif);
                });
    }

    private NotificationResponse toResponse(Notification n) {
        return NotificationResponse.builder()
                .id(String.valueOf(n.getId()))
                .title(n.getTitle())
                .body(n.getBody())
                .type(n.getType())
                .referenceId(n.getReferenceId() != null ? String.valueOf(n.getReferenceId()) : null)
                .isRead(Boolean.TRUE.equals(n.getIsRead()) ? "1" : "0")
                .createdAt(n.getCreatedAt() != null ? n.getCreatedAt().toString() : null)
                .build();
    }
}
