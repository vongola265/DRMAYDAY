package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.Notification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface NotificationRepository extends JpaRepository<Notification, Long> {
    List<Notification> findByTaiKhoan_MaTaiKhoanOrderByCreatedAtDesc(Long maTaiKhoan);

    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true WHERE n.taiKhoan.maTaiKhoan = :maTaiKhoan AND n.isRead = false")
    int markAllAsReadByTaiKhoan(@Param("maTaiKhoan") Long maTaiKhoan);
}
