package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.time.LocalDate;
import java.time.OffsetDateTime;

@Entity
@Table(name = "nhatkyuashangngay", uniqueConstraints = {
        @UniqueConstraint(name = "uq_nhatkyuas_benhnhan_ngay", columnNames = {"ma_benh_nhan", "ngay_cham_diem"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class NhatKyUasHangNgay {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_nhat_ky_uas")
    Long maNhatKyUas;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_chu_ky")
    ChuKyTheoDoiUas7 chuKy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_ho_so_man")
    BenhAnMayDayMan benhAnMan;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_benh_nhan", nullable = false)
    BenhNhan benhNhan;

    @Column(name = "ngay_cham_diem", nullable = false)
    LocalDate ngayChamDiem;

    @Column(name = "ngay_thu_may_trong_chu_ky")
    Short ngayThuMayTrongChuKy;

    @Column(name = "diem_san_phu_hss", nullable = false)
    Short diemSanPhuHss;

    @Column(name = "diem_ngua_iss", nullable = false)
    Short diemNguaIss;

    @Column(name = "diem_uas_ngay", insertable = false, updatable = false)
    Short diemUasNgay;

    @Column(name = "trang_thai_dung_thuoc", length = 50)
    String trangThaiDungThuoc;

    @Builder.Default
    @Column(name = "trang_thai_ngay", length = 50)
    String trangThaiNgay = "HOP_LE";

    @Column(name = "thoi_diem_cap_nhat", nullable = false)
    OffsetDateTime thoiDiemCapNhat;

    @PrePersist
    @PreUpdate
    protected void onSave() {
        this.thoiDiemCapNhat = OffsetDateTime.now();
        if (this.trangThaiNgay == null) {
            this.trangThaiNgay = "HOP_LE";
        }
    }
}
