package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.math.BigDecimal;

@Entity
@Table(name = "ketquacanlamsangman")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class KetQuaCanLamSangMan {
    @Id
    @Column(name = "ma_ket_qua_can_lam_sang")
    Long maKetQuaCanLamSang;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "ma_ket_qua_can_lam_sang")
    KetQuaCanLamSang ketQuaCanLamSang;

    @Column(name = "loai_ket_qua_can_lam_sang", insertable = false, updatable = false, length = 3)
    String loaiKetQuaCanLamSang;

    @Column(name = "test_huyet_thanh_tu_than", length = 12)
    String testHuyetThanhTuThan;

    @Column(name = "ige_khang_tpo_ket_qua", length = 12)
    String igeKhangTpoKetQua;

    @Column(name = "bat_ket_qua", length = 12)
    String batKetQua;

    @Column(name = "ige_khang_il24_ket_qua", length = 12)
    String igeKhangIl24KetQua;

    @Column(name = "asst_duong_kinh_mm", precision = 12, scale = 4)
    BigDecimal asstDuongKinhMm;

    @Column(name = "eo", precision = 12, scale = 4)
    BigDecimal eo;

    @Column(name = "ba_bach_cau", precision = 12, scale = 4)
    BigDecimal baBachCau;

    @Column(name = "anti_tpo", precision = 12, scale = 4)
    BigDecimal antiTpo;

    @Column(name = "tsh", precision = 12, scale = 4)
    BigDecimal tsh;

    @Column(name = "ft4", precision = 12, scale = 4)
    BigDecimal ft4;

    @Column(name = "ft3", precision = 12, scale = 4)
    BigDecimal ft3;

    @Column(name = "mau_lang_2h", precision = 12, scale = 4)
    BigDecimal mauLang2h;

    @Column(name = "mau_lang_1h", precision = 12, scale = 4)
    BigDecimal mauLang1h;

    @Column(name = "ana_hep2", length = 12)
    String anaHep2;

    @Column(name = "sieu_am_tuyen_giap", columnDefinition = "TEXT")
    String sieuAmTuyenGiap;
}
