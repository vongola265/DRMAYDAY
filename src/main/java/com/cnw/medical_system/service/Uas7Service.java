package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.request.CreateUas7ScoreRequest;
import com.cnw.medical_system.dto.response.Uas7EligibilityResponse;
import com.cnw.medical_system.dto.response.Uas7ScoreResponse;
import com.cnw.medical_system.entity.*;
import com.cnw.medical_system.exception.BusinessException;
import com.cnw.medical_system.repository.*;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class Uas7Service {

    TaiKhoanRepository taiKhoanRepository;
    BenhNhanRepository benhNhanRepository;
    HoSoBenhAnRepository hoSoBenhAnRepository;
    BenhAnMayDayManRepository benhAnMayDayManRepository;
    ChuKyTheoDoiUas7Repository chuKyTheoDoiUas7Repository;
    NhatKyUasHangNgayRepository nhatKyUasHangNgayRepository;

    private TaiKhoan getCurrentAccount() {
        String username = SecurityContextHolder.getContext().getAuthentication().getName();
        return taiKhoanRepository.findByTenDangNhap(username)
                .orElseThrow(() -> new BusinessException("9992", "Không tìm thấy thông tin tài khoản"));
    }

    /**
     * API 1 (uas701): Kiểm tra điều kiện bệnh nhân có được chấm điểm UAS7 hay không
     */
    @Transactional(readOnly = true)
    public Uas7EligibilityResponse checkEligibility() {
        TaiKhoan currentAccount = getCurrentAccount();
        Long maNguoi = currentAccount.getNguoi().getMaNguoi();

        Optional<BenhNhan> benhNhanOpt = benhNhanRepository.findById(maNguoi);
        if (benhNhanOpt.isEmpty()) {
            return Uas7EligibilityResponse.builder()
                    .eligible("false")
                    .build();
        }

        BenhNhan benhNhan = benhNhanOpt.get();
        Optional<HoSoBenhAn> activeRecordOpt = hoSoBenhAnRepository
                .findFirstByBenhNhan_MaBenhNhanAndTrangThaiInOrderByMaHoSoDesc(
                        benhNhan.getMaBenhNhan(),
                        List.of("pending", "in_progress")
                );

        if (activeRecordOpt.isEmpty()) {
            return Uas7EligibilityResponse.builder()
                    .eligible("false")
                    .patientId(String.valueOf(benhNhan.getMaBenhNhan()))
                    .build();
        }

        return Uas7EligibilityResponse.builder()
                .eligible("true")
                .medicalRecordId(String.valueOf(activeRecordOpt.get().getMaHoSo()))
                .patientId(String.valueOf(benhNhan.getMaBenhNhan()))
                .build();
    }

    /**
     * API 2 (uas702): Lưu điểm HSS và ISS hàng ngày của UAS7
     */
    @Transactional
    public Uas7ScoreResponse createDailyScore(CreateUas7ScoreRequest request) {
        TaiKhoan currentAccount = getCurrentAccount();
        Long maNguoi = currentAccount.getNguoi().getMaNguoi();

        BenhNhan benhNhan = benhNhanRepository.findById(maNguoi)
                .orElseThrow(() -> new BusinessException("9992", "Không tìm thấy hồ sơ bệnh nhân"));

        // 1. Parse & validate ngày chấm điểm
        LocalDate scoreDate;
        try {
            scoreDate = LocalDate.parse(request.getScoreDate().trim());
        } catch (DateTimeParseException e) {
            throw new BusinessException("1004", "Định dạng ngày chấm điểm không hợp lệ (YYYY-MM-DD)");
        }

        // 2. Parse & validate điểm HSS (0..3) và ISS (0..3)
        short hss;
        short iss;
        try {
            hss = Short.parseShort(request.getHss7().trim());
            iss = Short.parseShort(request.getIss7().trim());
        } catch (NumberFormatException e) {
            throw new BusinessException("1004", "Điểm HSS và ISS phải là số nguyên từ 0 đến 3");
        }

        if (hss < 0 || hss > 3 || iss < 0 || iss > 3) {
            throw new BusinessException("1004", "Điểm HSS và ISS chỉ nằm trong khoảng từ 0 đến 3");
        }

        // 3. Validate ràng buộc UNIQUE(ma_benh_nhan, ngay_cham_diem)
        if (nhatKyUasHangNgayRepository.existsByBenhNhan_MaBenhNhanAndNgayChamDiem(benhNhan.getMaBenhNhan(), scoreDate)) {
            throw new BusinessException("1010", "Bệnh nhân đã chấm điểm UAS7 cho ngày này rồi");
        }

        // 4. Tìm hồ sơ bệnh án mề đay mạn tính đang active (nếu có)
        BenhAnMayDayMan benhAnMan = null;
        if (request.getMedicalRecordId() != null && !request.getMedicalRecordId().isBlank()) {
            try {
                Long recordId = Long.parseLong(request.getMedicalRecordId().trim());
                benhAnMan = benhAnMayDayManRepository.findById(recordId).orElse(null);
            } catch (NumberFormatException ignored) {
            }
        } else {
            Optional<HoSoBenhAn> activeRecord = hoSoBenhAnRepository
                    .findFirstByBenhNhan_MaBenhNhanAndTrangThaiInOrderByMaHoSoDesc(
                            benhNhan.getMaBenhNhan(),
                            List.of("pending", "in_progress")
                    );
            if (activeRecord.isPresent()) {
                benhAnMan = benhAnMayDayManRepository.findById(activeRecord.get().getMaHoSo()).orElse(null);
            }
        }

        // 5. Tìm hoặc tự động tạo chu kỳ 7 ngày (ngay_ket_thuc = ngay_bat_dau + 6)
        ChuKyTheoDoiUas7 chuKy = chuKyTheoDoiUas7Repository
                .findFirstByBenhNhan_MaBenhNhanAndTrangThaiChuKyAndNgayBatDauLessThanEqualAndNgayKetThucGreaterThanEqual(
                        benhNhan.getMaBenhNhan(), "DANG_THEO_DOI", scoreDate, scoreDate
                )
                .orElseGet(() -> {
                    ChuKyTheoDoiUas7 newCycle = ChuKyTheoDoiUas7.builder()
                            .benhNhan(benhNhan)
                            .ngayBatDau(scoreDate)
                            .ngayKetThuc(scoreDate.plusDays(6))
                            .trangThaiChuKy("DANG_THEO_DOI")
                            .build();
                    return chuKyTheoDoiUas7Repository.save(newCycle);
                });

        short dayInCycle = (short) (ChronoUnit.DAYS.between(chuKy.getNgayBatDau(), scoreDate) + 1);
        if (dayInCycle < 1 || dayInCycle > 7) {
            dayInCycle = 1;
        }

        NhatKyUasHangNgay nhatKy = NhatKyUasHangNgay.builder()
                .chuKy(chuKy)
                .benhAnMan(benhAnMan)
                .benhNhan(benhNhan)
                .ngayChamDiem(scoreDate)
                .ngayThuMayTrongChuKy(dayInCycle)
                .diemSanPhuHss(hss)
                .diemNguaIss(iss)
                .trangThaiDungThuoc(request.getMedicationStatus())
                .trangThaiNgay("HOP_LE")
                .build();

        NhatKyUasHangNgay saved = nhatKyUasHangNgayRepository.save(nhatKy);
        int dailyTotal = hss + iss;

        return Uas7ScoreResponse.builder()
                .id(String.valueOf(saved.getMaNhatKyUas()))
                .patientId(String.valueOf(benhNhan.getMaBenhNhan()))
                .cycleId(String.valueOf(chuKy.getMaChuKy()))
                .dayInCycle(String.valueOf(dayInCycle))
                .scoreDate(saved.getNgayChamDiem().toString())
                .hss7(String.valueOf(saved.getDiemSanPhuHss()))
                .iss7(String.valueOf(saved.getDiemNguaIss()))
                .dailyScore(String.valueOf(dailyTotal))
                .medicationStatus(saved.getTrangThaiDungThuoc())
                .build();
    }

    /**
     * API 3 (uas704): Lấy lịch sử chấm điểm UAS7 của bệnh nhân
     */
    @Transactional(readOnly = true)
    public List<Uas7ScoreResponse> getUas7History(Long patientId) {
        TaiKhoan currentAccount = getCurrentAccount();
        String role = currentAccount.getVaiTro() != null ? currentAccount.getVaiTro().getTenVaiTro() : "";

        if (!benhNhanRepository.existsById(patientId)) {
            throw new BusinessException("9992", "Không tìm thấy bệnh nhân với ID: " + patientId);
        }

        // Bệnh nhân chỉ được xem lịch sử của chính mình; Bác sĩ/Admin được xem của bệnh nhân
        if ("benh_nhan".equalsIgnoreCase(role)
                && !currentAccount.getNguoi().getMaNguoi().equals(patientId)) {
            throw new BusinessException("1009", "Bạn không có quyền xem lịch sử UAS7 của bệnh nhân khác");
        }

        return nhatKyUasHangNgayRepository.findByBenhNhan_MaBenhNhanOrderByNgayChamDiemDesc(patientId)
                .stream()
                .map(item -> {
                    int total = item.getDiemUasNgay() != null
                            ? item.getDiemUasNgay()
                            : (item.getDiemSanPhuHss() + item.getDiemNguaIss());
                    return Uas7ScoreResponse.builder()
                            .id(String.valueOf(item.getMaNhatKyUas()))
                            .patientId(String.valueOf(patientId))
                            .cycleId(item.getChuKy() != null ? String.valueOf(item.getChuKy().getMaChuKy()) : null)
                            .dayInCycle(item.getNgayThuMayTrongChuKy() != null ? String.valueOf(item.getNgayThuMayTrongChuKy()) : null)
                            .scoreDate(item.getNgayChamDiem().toString())
                            .hss7(String.valueOf(item.getDiemSanPhuHss()))
                            .iss7(String.valueOf(item.getDiemNguaIss()))
                            .dailyScore(String.valueOf(total))
                            .medicationStatus(item.getTrangThaiDungThuoc())
                            .build();
                })
                .toList();
    }
}
