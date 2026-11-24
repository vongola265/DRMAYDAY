package com.cnw.medical_system.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.time.OffsetDateTime;

@Entity
@Table(name = "thuoc")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class Thuoc {
    @Id
    @Column(name = "ma_thuoc", length = 50)
    String maThuoc;

    @Column(name = "ten_thuoc", nullable = false, length = 255)
    String tenThuoc;

    @Column(name = "hoat_chat", length = 255)
    String hoatChat;

    @Column(name = "nhom_dieu_tri", length = 100)
    String nhomDieuTri;

    @Column(name = "thoi_diem_tao", nullable = false, updatable = false)
    OffsetDateTime thoiDiemTao;

    @Column(name = "thoi_diem_cap_nhat", nullable = false)
    OffsetDateTime thoiDiemCapNhat;

    @PrePersist
    protected void onCreate() {
        OffsetDateTime now = OffsetDateTime.now();
        this.thoiDiemTao = now;
        this.thoiDiemCapNhat = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.thoiDiemCapNhat = OffsetDateTime.now();
    }
}
