package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.UserFcmToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface UserFcmTokenRepository extends JpaRepository<UserFcmToken, Long> {
    Optional<UserFcmToken> findByTaiKhoan_MaTaiKhoanAndFcmToken(Long maTaiKhoan, String fcmToken);
    List<UserFcmToken> findByTaiKhoan_MaTaiKhoan(Long maTaiKhoan);
}
