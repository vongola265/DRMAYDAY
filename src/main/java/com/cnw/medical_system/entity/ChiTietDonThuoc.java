package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.time.OffsetDateTime;

@Entity
@Table(name = "chitietdonthuoc")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ChiTietDonThuoc {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_chi_tiet_don_thuoc")
    Long maChiTietDonThuoc;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_don_thuoc", nullable = false)
    DonThuoc donThuoc;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_thuoc")
    Thuoc thuoc;

    @Column(name = "ten_thuoc_bo_sung", length = 255)
    String tenThuocBoSung;

    @Column(name = "lieu_dung", nullable = false, length = 100)
    String lieuDung;

    @Column(name = "thoi_gian_dung", nullable = false, length = 100)
    String thoiGianDung;

    @Column(name = "ma_ke_hoach_dieu_tri", length = 50)
    String maKeHoachDieuTri;

    @Column(name = "thoi_diem_tao", nullable = false, updatable = false)
    OffsetDateTime thoiDiemTao;

    @PrePersist
    protected void onCreate() {
        this.thoiDiemTao = OffsetDateTime.now();
    }
}
