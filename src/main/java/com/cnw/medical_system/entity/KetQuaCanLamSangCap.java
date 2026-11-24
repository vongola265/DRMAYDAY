package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.math.BigDecimal;

@Entity
@Table(name = "ketquacanlamsangcap")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class KetQuaCanLamSangCap {
    @Id
    @Column(name = "ma_ket_qua_can_lam_sang")
    Long maKetQuaCanLamSang;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "ma_ket_qua_can_lam_sang")
    KetQuaCanLamSang ketQuaCanLamSang;

    @Column(name = "loai_ket_qua_can_lam_sang", insertable = false, updatable = false, length = 3)
    String loaiKetQuaCanLamSang;

    @Column(name = "lym", precision = 12, scale = 4)
    BigDecimal lym;

    @Column(name = "neu", precision = 12, scale = 4)
    BigDecimal neu;

    @Column(name = "plt", precision = 12, scale = 4)
    BigDecimal plt;

    @Column(name = "tryptase_cap", precision = 12, scale = 4)
    BigDecimal tryptaseCap;

    @Column(name = "tryptase_nen", precision = 12, scale = 4)
    BigDecimal tryptaseNen;

    @Column(name = "nlr", insertable = false, updatable = false)
    BigDecimal nlr;

    @Column(name = "plr", insertable = false, updatable = false)
    BigDecimal plr;
}
