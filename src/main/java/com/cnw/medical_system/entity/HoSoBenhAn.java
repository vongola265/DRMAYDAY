package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

@Entity
@Table(name = "hosobenhan")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class HoSoBenhAn {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_ho_so")
    Long maHoSo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_benh_nhan", nullable = false)
    BenhNhan benhNhan;

    @Column(name = "loai_benh_an", nullable = false, columnDefinition = "TEXT")
    String loaiBenhAn;

    @Column(name = "ma_subtype_cap", insertable = false, updatable = false)
    Long maSubtypeCap;

    @Column(name = "ma_subtype_man", insertable = false, updatable = false)
    Long maSubtypeMan;

    @Column(name = "thoi_diem_kham_lan_dau")
    OffsetDateTime thoiDiemKhamLanDau;

    @Column(name = "ngay_bat_dau_dieu_tri_ngoai_tru")
    LocalDate ngayBatDauDieuTriNgoaiTru;

    @Column(name = "ngay_ket_thuc_dieu_tri_ngoai_tru")
    LocalDate ngayKetThucDieuTriNgoaiTru;

    @Column(name = "chan_doan_tuyen_truoc", columnDefinition = "TEXT")
    String chanDoanTuyenTruoc;

    @Column(name = "chan_doan_ban_dau_phong_kham", columnDefinition = "TEXT")
    String chanDoanBanDauPhongKham;

    @Column(name = "ket_qua_dieu_tri_bao_hiem", columnDefinition = "TEXT")
    String ketQuaDieuTriBaoHiem;

    @Column(name = "thoi_gian_khoi_phat_tuan", precision = 12, scale = 2)
    BigDecimal thoiGianKhoiPhatTuan;

    @Column(name = "trang_thai", nullable = false, columnDefinition = "TEXT")
    String trangThai;

    @Column(name = "tien_su_gia_dinh", columnDefinition = "TEXT")
    String tienSuGiaDinh;

    @Column(name = "tien_su_gia_dinh_ghi_ro", columnDefinition = "TEXT")
    String tienSuGiaDinhGhiRo;

    @Column(name = "da_dieu_tri_truoc_kham")
    Boolean daDieuTriTruocKham;
}
