package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.time.LocalDate;

@Entity
@Table(name = "chidanngungthuoc")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ChiDanNgungThuoc {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_chi_dan_ngung")
    Long maChiDanNgung;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_don_thuoc", nullable = false)
    DonThuoc donThuoc;

    @Column(name = "thuoc_can_ngung", nullable = false, length = 255)
    String thuocCanNgung;

    @Column(name = "ngung_tu_ngay")
    LocalDate ngungTuNgay;

    @Column(name = "thoi_gian_ngung_ngay")
    Integer thoiGianNgungNgay;

    @Column(name = "muc_dich", length = 100)
    String mucDich;

    @Column(name = "muc_dich_khac_ghi_ro", length = 255)
    String mucDichKhacGhiRo;
}
