package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.HoSoBenhAn;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface HoSoBenhAnRepository extends JpaRepository<HoSoBenhAn, Long> {
    List<HoSoBenhAn> findByBenhNhan_MaBenhNhanAndTrangThaiInOrderByMaHoSoDesc(Long maBenhNhan, List<String> trangThais);
    Optional<HoSoBenhAn> findFirstByBenhNhan_MaBenhNhanAndTrangThaiInOrderByMaHoSoDesc(Long maBenhNhan, List<String> trangThais);
}
