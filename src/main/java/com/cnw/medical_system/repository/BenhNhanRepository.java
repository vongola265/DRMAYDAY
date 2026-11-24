package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.BenhNhan;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.Optional;

@Repository
public interface BenhNhanRepository extends JpaRepository<BenhNhan, Long> {
    Optional<BenhNhan> findByNguoi_MaNguoi(Long maNguoi);
}
