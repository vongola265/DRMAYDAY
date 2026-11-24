package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Entity
@Table(name = "nhanvien")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class NhanVien {
    @Id
    @Column(name = "ma_nhan_vien")
    Long maNhanVien;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "ma_nhan_vien", referencedColumnName = "ma_nguoi")
    Nguoi nguoi;

    @Column(name = "ma_chi_nhanh")
    Long maChiNhanh;

    @Column(name = "ma_khoa")
    Long maKhoa;

    @Column(name = "ma_phong")
    Long maPhong;
}
