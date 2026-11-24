package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.NhatKyUasHangNgay;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.time.LocalDate;
import java.util.List;

@Repository
public interface NhatKyUasHangNgayRepository extends JpaRepository<NhatKyUasHangNgay, Long> {
    boolean existsByBenhNhan_MaBenhNhanAndNgayChamDiem(Long maBenhNhan, LocalDate ngayChamDiem);
    List<NhatKyUasHangNgay> findByBenhNhan_MaBenhNhanOrderByNgayChamDiemDesc(Long maBenhNhan);
}
