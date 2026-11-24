package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.ChuKyTheoDoiUas7;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.time.LocalDate;
import java.util.Optional;

@Repository
public interface ChuKyTheoDoiUas7Repository extends JpaRepository<ChuKyTheoDoiUas7, Long> {
    Optional<ChuKyTheoDoiUas7> findFirstByBenhNhan_MaBenhNhanAndTrangThaiChuKyAndNgayBatDauLessThanEqualAndNgayKetThucGreaterThanEqual(
            Long maBenhNhan, String trangThaiChuKy, LocalDate ngay1, LocalDate ngay2);
}
