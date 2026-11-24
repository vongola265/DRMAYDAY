package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.KetQuaCanLamSang;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface KetQuaCanLamSangRepository extends JpaRepository<KetQuaCanLamSang, Long> {
    List<KetQuaCanLamSang> findByPhienKham_HoSoBenhAn_MaHoSoOrderByMaKetQuaCanLamSangDesc(Long maHoSo);
}
