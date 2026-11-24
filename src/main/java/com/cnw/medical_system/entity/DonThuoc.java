package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "donthuoc")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DonThuoc {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_don_thuoc")
    Long maDonThuoc;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_ho_so", nullable = false)
    HoSoBenhAn hoSoBenhAn;

    @Builder.Default
    @Column(name = "ngay_ke_don", nullable = false)
    LocalDate ngayKeDon = LocalDate.now();

    @Builder.Default
    @Column(name = "trang_thai_don", length = 50)
    String trangThaiDon = "DANG_DIEU_TRI";

    @Column(name = "ghi_chu_dieu_tri", columnDefinition = "TEXT")
    String ghiChuDieuTri;

    @Builder.Default
    @Column(name = "ngung_thuoc_lan_sau")
    Boolean ngungThuocLanSau = false;

    @Column(name = "thuoc_can_ngung_truoc_tai_kham", columnDefinition = "TEXT")
    String thuocCanNgungTruocTaiKham;

    @Column(name = "thoi_diem_tao", nullable = false, updatable = false)
    OffsetDateTime thoiDiemTao;

    @Column(name = "thoi_diem_cap_nhat", nullable = false)
    OffsetDateTime thoiDiemCapNhat;

    @Builder.Default
    @OneToMany(mappedBy = "donThuoc", cascade = CascadeType.ALL, orphanRemoval = true)
    List<ChiTietDonThuoc> chiTietDonThuocs = new ArrayList<>();

    @Builder.Default
    @OneToMany(mappedBy = "donThuoc", cascade = CascadeType.ALL, orphanRemoval = true)
    List<ChiDanNgungThuoc> chiDanNgungThuocs = new ArrayList<>();

    @PrePersist
    protected void onCreate() {
        OffsetDateTime now = OffsetDateTime.now();
        this.thoiDiemTao = now;
        this.thoiDiemCapNhat = now;
        if (this.ngayKeDon == null) {
            this.ngayKeDon = LocalDate.now();
        }
        if (this.trangThaiDon == null) {
            this.trangThaiDon = "DANG_DIEU_TRI";
        }
        if (this.ngungThuocLanSau == null) {
            this.ngungThuocLanSau = false;
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.thoiDiemCapNhat = OffsetDateTime.now();
    }
}
