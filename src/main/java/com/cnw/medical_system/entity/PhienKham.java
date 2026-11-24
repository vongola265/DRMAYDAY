package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Table(name = "phienkham")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class PhienKham {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_phien_kham")
    Long maPhienKham;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_ho_so", nullable = false)
    HoSoBenhAn hoSoBenhAn;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_bac_si", nullable = false)
    NhanVien bacSi;

    @Column(name = "ma_phong_kham")
    Long maPhongKham;

    @Column(name = "loai_benh_an", nullable = false, columnDefinition = "TEXT")
    String loaiBenhAn;

    @Column(name = "ngay_kham", nullable = false)
    LocalDate ngayKham;

    @Column(name = "lan_kham_thu", nullable = false)
    Integer lanKhamThu;

    @Column(name = "loai_phien_kham", columnDefinition = "TEXT")
    String loaiPhienKham;

    @Column(name = "luu_huyet_thanh")
    Boolean luuHuyetThanh;

    @Column(name = "sot")
    Boolean sot;

    @Column(name = "sot_nhiet_do_c", precision = 4, scale = 1)
    BigDecimal sotNhietDoC;

    @Column(name = "ngay_hen_tai_kham")
    LocalDate ngayHenTaiKham;

    @Column(name = "tom_tat_buoi_kham", columnDefinition = "TEXT")
    String tomTatBuoiKham;

    @Column(name = "huong_xu_tri_lan_sau", columnDefinition = "TEXT")
    String huongXuTriLanSau;

    @Column(name = "dan_do", columnDefinition = "TEXT")
    String danDo;
}
