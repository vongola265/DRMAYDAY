package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.math.BigDecimal;
import java.time.OffsetDateTime;

@Entity
@Table(name = "ketquacanlamsang")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class KetQuaCanLamSang {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_ket_qua_can_lam_sang")
    Long maKetQuaCanLamSang;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_phien_kham", nullable = false)
    PhienKham phienKham;

    @Column(name = "loai_ket_qua_can_lam_sang", nullable = false, length = 3)
    String loaiKetQuaCanLamSang;

    @Column(name = "wbc", precision = 12, scale = 4)
    BigDecimal wbc;

    @Column(name = "crp", precision = 12, scale = 4)
    BigDecimal crp;

    @Column(name = "ige_toan_phan", precision = 12, scale = 4)
    BigDecimal igeToanPhan;

    @Column(name = "can_lam_sang_khac_ghi_chu", columnDefinition = "TEXT")
    String canLamSangKhacGhiChu;

    @Column(name = "xet_nghiem_khac", columnDefinition = "TEXT")
    String xetNghiemKhac;

    @Column(name = "thoi_diem_thuc_hien")
    OffsetDateTime thoiDiemThucHien;

    @Column(name = "thoi_diem_cap_nhat", nullable = false)
    OffsetDateTime thoiDiemCapNhat;

    @OneToOne(mappedBy = "ketQuaCanLamSang", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    KetQuaCanLamSangCap chiTietCap;

    @OneToOne(mappedBy = "ketQuaCanLamSang", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    KetQuaCanLamSangMan chiTietMan;

    @PrePersist
    @PreUpdate
    protected void onSave() {
        this.thoiDiemCapNhat = OffsetDateTime.now();
    }
}
