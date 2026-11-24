package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.DonThuoc;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface DonThuocRepository extends JpaRepository<DonThuoc, Long> {
    List<DonThuoc> findByHoSoBenhAn_MaHoSoOrderByNgayKeDonDesc(Long maHoSo);
}
