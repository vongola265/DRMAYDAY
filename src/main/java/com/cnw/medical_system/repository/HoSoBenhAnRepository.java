package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.HoSoBenhAn;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface HoSoBenhAnRepository extends JpaRepository<HoSoBenhAn, Long>, JpaSpecificationExecutor<HoSoBenhAn> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select record from HoSoBenhAn record where record.maHoSo=:id")
    Optional<HoSoBenhAn> findForUpdate(@Param("id") Long id);

    Page<HoSoBenhAn> findByBenhNhan_MaBenhNhan(Long maBenhNhan, Pageable pageable);

    List<HoSoBenhAn> findByBenhNhan_MaBenhNhanOrderByThoiDiemTaoDesc(Long maBenhNhan);

    List<HoSoBenhAn> findByBenhNhan_MaBenhNhanAndDuLieuKiemThuFalseOrderByThoiDiemTaoDesc(Long maBenhNhan);

    long countByBenhNhan_MaBenhNhan(Long maBenhNhan);

    long countByBenhNhan_MaBenhNhanAndTrangThaiIgnoreCase(Long maBenhNhan, String trangThai);

    long countByBenhNhan_MaBenhNhanAndLoaiBenhAnIgnoreCase(Long maBenhNhan, String loaiBenhAn);
}
