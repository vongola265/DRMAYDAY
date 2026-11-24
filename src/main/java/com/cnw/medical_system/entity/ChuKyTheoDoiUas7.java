package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.time.LocalDate;
import java.time.OffsetDateTime;

@Entity
@Table(name = "chukytheodoiuas7")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ChuKyTheoDoiUas7 {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_chu_ky")
    Long maChuKy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_benh_nhan", nullable = false)
    BenhNhan benhNhan;

    @Column(name = "ngay_bat_dau", nullable = false)
    LocalDate ngayBatDau;

    @Column(name = "ngay_ket_thuc", nullable = false)
    LocalDate ngayKetThuc;

    @Builder.Default
    @Column(name = "trang_thai_chu_ky", length = 50)
    String trangThaiChuKy = "DANG_THEO_DOI";

    @Column(name = "thoi_diem_tao", nullable = false, updatable = false)
    OffsetDateTime thoiDiemTao;

    @Column(name = "thoi_diem_cap_nhat", nullable = false)
    OffsetDateTime thoiDiemCapNhat;

    @PrePersist
    protected void onCreate() {
        OffsetDateTime now = OffsetDateTime.now();
        this.thoiDiemTao = now;
        this.thoiDiemCapNhat = now;
        if (this.trangThaiChuKy == null) {
            this.trangThaiChuKy = "DANG_THEO_DOI";
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.thoiDiemCapNhat = OffsetDateTime.now();
    }
}
