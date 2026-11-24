package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.PhienKham;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface PhienKhamRepository extends JpaRepository<PhienKham, Long> {
    List<PhienKham> findByHoSoBenhAn_MaHoSoOrderByLanKhamThuDesc(Long maHoSo);
    Optional<PhienKham> findFirstByHoSoBenhAn_MaHoSoOrderByLanKhamThuDesc(Long maHoSo);
    boolean existsByHoSoBenhAn_MaHoSoAndBacSi_MaNhanVien(Long maHoSo, Long maBacSi);
}
