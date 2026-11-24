package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.request.*;
import com.cnw.medical_system.dto.response.LabResultResponse;
import com.cnw.medical_system.dto.response.PrescriptionResponse;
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
import java.time.OffsetDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class ClinicalService {

    TaiKhoanRepository taiKhoanRepository;
    HoSoBenhAnRepository hoSoBenhAnRepository;
    PhienKhamRepository phienKhamRepository;
    ThuocRepository thuocRepository;
    DonThuocRepository donThuocRepository;
    KetQuaCanLamSangRepository ketQuaCanLamSangRepository;
    NotificationService notificationService;

    private TaiKhoan getCurrentAccount() {
        String username = SecurityContextHolder.getContext().getAuthentication().getName();
        return taiKhoanRepository.findByTenDangNhap(username)
                .orElseThrow(() -> new BusinessException("9992", "Không tìm thấy thông tin tài khoản"));
    }

    /**
     * API 4 (rx01): Kê đơn thuốc mới (Master - Detail)
     */
    @Transactional
    public PrescriptionResponse createPrescription(CreatePrescriptionRequest request) {
        TaiKhoan currentAccount = getCurrentAccount();
        String role = currentAccount.getVaiTro() != null ? currentAccount.getVaiTro().getTenVaiTro() : "";

        if (!"bac_si".equalsIgnoreCase(role) && !"admin".equalsIgnoreCase(role)) {
            throw new BusinessException("1009", "Chỉ bác sĩ điều trị mới có quyền kê đơn thuốc");
        }

        HoSoBenhAn hoSo = hoSoBenhAnRepository.findById(request.getMedicalRecordId())
                .orElseThrow(() -> new BusinessException("9992", "Hồ sơ bệnh án không tồn tại"));

        // Kiểm tra bác sĩ có phụ trách bệnh án này không (nếu role là bac_si)
        if ("bac_si".equalsIgnoreCase(role)) {
            Long maBacSi = currentAccount.getNguoi().getMaNguoi();
            boolean isAssigned = phienKhamRepository.existsByHoSoBenhAn_MaHoSoAndBacSi_MaNhanVien(hoSo.getMaHoSo(), maBacSi);
            if (!isAssigned) {
                throw new BusinessException("1009", "Bác sĩ không được phân công phụ trách hồ sơ bệnh án này");
            }
        }

        DonThuoc donThuoc = DonThuoc.builder()
                .hoSoBenhAn(hoSo)
                .ngayKeDon(LocalDate.now())
                .trangThaiDon("DANG_DIEU_TRI")
                .ghiChuDieuTri(request.getTreatmentNote())
                .ngungThuocLanSau(Boolean.TRUE.equals(request.getStopNextVisit()))
                .thuocCanNgungTruocTaiKham(request.getMedicinesToStopBeforeRevisit())
                .build();

        List<ChiTietDonThuoc> chiTietList = new ArrayList<>();
        for (PrescriptionItemRequest item : request.getMedicines()) {
            Thuoc thuoc = null;
            if (item.getMedicineCode() != null && !item.getMedicineCode().isBlank()) {
                thuoc = thuocRepository.findById(item.getMedicineCode().trim())
                        .orElseThrow(() -> new BusinessException("9992", "Mã thuốc không tồn tại: " + item.getMedicineCode()));
            } else if (item.getMedicineName() == null || item.getMedicineName().isBlank()) {
                throw new BusinessException("1002", "Phải cung cấp mã thuốc (medicine_code) hoặc tên thuốc (medicine_name)");
            }

            ChiTietDonThuoc chiTiet = ChiTietDonThuoc.builder()
                    .donThuoc(donThuoc)
                    .thuoc(thuoc)
                    .tenThuocBoSung(item.getMedicineName())
                    .lieuDung(item.getDosage())
                    .thoiGianDung(item.getDuration())
                    .maKeHoachDieuTri(item.getTreatmentPlanCode())
                    .build();
            chiTietList.add(chiTiet);
        }
        donThuoc.setChiTietDonThuocs(chiTietList);

        if (request.getStopInstructions() != null && !request.getStopInstructions().isEmpty()) {
            List<ChiDanNgungThuoc> chiDanList = new ArrayList<>();
            for (StopMedicationRequest stopReq : request.getStopInstructions()) {
                if (stopReq.getMedicineName() == null || stopReq.getMedicineName().isBlank()) {
                    throw new BusinessException("1002", "Tên thuốc cần ngừng không được để trống");
                }
                LocalDate stopDate = null;
                if (stopReq.getStopFromDate() != null && !stopReq.getStopFromDate().isBlank()) {
                    try {
                        stopDate = LocalDate.parse(stopReq.getStopFromDate().trim());
                    } catch (Exception e) {
                        throw new BusinessException("1004", "Định dạng ngày ngừng thuốc không hợp lệ (YYYY-MM-DD)");
                    }
                }
                ChiDanNgungThuoc chiDan = ChiDanNgungThuoc.builder()
                        .donThuoc(donThuoc)
                        .thuocCanNgung(stopReq.getMedicineName())
                        .ngungTuNgay(stopDate)
                        .thoiGianNgungNgay(stopReq.getStopDays())
                        .mucDich(stopReq.getPurpose())
                        .mucDichKhacGhiRo(stopReq.getOtherPurposeDetail())
                        .build();
                chiDanList.add(chiDan);
            }
            donThuoc.setChiDanNgungThuocs(chiDanList);
        }

        DonThuoc saved = donThuocRepository.save(donThuoc);

        // Tự động tạo thông báo nội bộ cho bệnh nhân khi có đơn thuốc mới
        if (hoSo.getBenhNhan() != null && hoSo.getBenhNhan().getNguoi() != null) {
            notificationService.createNotificationForUser(
                    hoSo.getBenhNhan().getNguoi().getMaNguoi(),
                    "Đơn thuốc mới",
                    "Bác sĩ vừa kê đơn thuốc mới cho hồ sơ bệnh án #" + hoSo.getMaHoSo(),
                    "PRESCRIPTION",
                    saved.getMaDonThuoc()
            );
        }

        List<PrescriptionResponse.PrescriptionItemResponse> itemResponses = saved.getChiTietDonThuocs().stream()
                .map(ct -> PrescriptionResponse.PrescriptionItemResponse.builder()
                        .itemId(ct.getMaChiTietDonThuoc())
                        .medicineCode(ct.getThuoc() != null ? ct.getThuoc().getMaThuoc() : null)
                        .medicineName(ct.getThuoc() != null ? ct.getThuoc().getTenThuoc() : ct.getTenThuocBoSung())
                        .dosage(ct.getLieuDung())
                        .duration(ct.getThoiGianDung())
                        .build())
                .toList();

        return PrescriptionResponse.builder()
                .prescriptionId(saved.getMaDonThuoc())
                .medicalRecordId(hoSo.getMaHoSo())
                .prescribedDate(saved.getNgayKeDon().toString())
                .status(saved.getTrangThaiDon())
                .treatmentNote(saved.getGhiChuDieuTri())
                .medicines(itemResponses)
                .build();
    }

    /**
     * API 5 (lab01): Tạo chỉ định xét nghiệm cận lâm sàng
     */
    @Transactional
    public LabResultResponse createLabRequest(CreateLabRequest request) {
        TaiKhoan currentAccount = getCurrentAccount();
        String role = currentAccount.getVaiTro() != null ? currentAccount.getVaiTro().getTenVaiTro() : "";

        if (!"bac_si".equalsIgnoreCase(role) && !"admin".equalsIgnoreCase(role)) {
            throw new BusinessException("1009", "Chỉ bác sĩ mới có quyền tạo chỉ định xét nghiệm");
        }

        HoSoBenhAn hoSo = hoSoBenhAnRepository.findById(request.getMedicalRecordId())
                .orElseThrow(() -> new BusinessException("9992", "Hồ sơ bệnh án không tồn tại"));

        PhienKham phienKham;
        if (request.getVisitId() != null) {
            phienKham = phienKhamRepository.findById(request.getVisitId())
                    .orElseThrow(() -> new BusinessException("9992", "Phiên khám không tồn tại"));
            if (!phienKham.getHoSoBenhAn().getMaHoSo().equals(hoSo.getMaHoSo())) {
                throw new BusinessException("1004", "Phiên khám không thuộc hồ sơ bệnh án đã chọn");
            }
        } else {
            phienKham = phienKhamRepository.findFirstByHoSoBenhAn_MaHoSoOrderByLanKhamThuDesc(hoSo.getMaHoSo())
                    .orElseThrow(() -> new BusinessException("9992", "Hồ sơ bệnh án chưa có phiên khám nào để gắn chỉ định"));
        }

        // Gộp danh sách các mục xét nghiệm được chỉ định vào bảng ketquacanlamsang
        List<String> testNames = request.getItems().stream()
                .map(i -> i.getNote() != null && !i.getNote().isBlank()
                        ? i.getTestName() + " (" + i.getNote() + ")"
                        : i.getTestName())
                .toList();

        KetQuaCanLamSang kq = KetQuaCanLamSang.builder()
                .phienKham(phienKham)
                .loaiKetQuaCanLamSang(hoSo.getLoaiBenhAn())
                .xetNghiemKhac(String.join("; ", testNames))
                .canLamSangKhacGhiChu(request.getGeneralNote())
                .thoiDiemThucHien(OffsetDateTime.now())
                .build();

        if ("CAP".equalsIgnoreCase(hoSo.getLoaiBenhAn())) {
            KetQuaCanLamSangCap cap = KetQuaCanLamSangCap.builder()
                    .ketQuaCanLamSang(kq)
                    .build();
            kq.setChiTietCap(cap);
        } else if ("MAN".equalsIgnoreCase(hoSo.getLoaiBenhAn())) {
            KetQuaCanLamSangMan man = KetQuaCanLamSangMan.builder()
                    .ketQuaCanLamSang(kq)
                    .build();
            kq.setChiTietMan(man);
        }

        KetQuaCanLamSang saved = ketQuaCanLamSangRepository.save(kq);

        if (hoSo.getBenhNhan() != null && hoSo.getBenhNhan().getNguoi() != null) {
            notificationService.createNotificationForUser(
                    hoSo.getBenhNhan().getNguoi().getMaNguoi(),
                    "Chỉ định xét nghiệm mới",
                    "Bác sĩ vừa chỉ định xét nghiệm cận lâm sàng cho hồ sơ #" + hoSo.getMaHoSo(),
                    "LAB_REQUEST",
                    saved.getMaKetQuaCanLamSang()
            );
        }

        return mapToLabResponse(saved);
    }

    /**
     * API 6 (lab02): Truy xuất kết quả xét nghiệm theo hồ sơ bệnh án
     */
    @Transactional(readOnly = true)
    public List<LabResultResponse> getLabResultsByRecord(Long recordId) {
        TaiKhoan currentAccount = getCurrentAccount();
        String role = currentAccount.getVaiTro() != null ? currentAccount.getVaiTro().getTenVaiTro() : "";

        HoSoBenhAn hoSo = hoSoBenhAnRepository.findById(recordId)
                .orElseThrow(() -> new BusinessException("9992", "Hồ sơ bệnh án không tồn tại"));

        // RBAC: Nếu là bệnh nhân thì chỉ được xem hồ sơ của chính mình
        if ("benh_nhan".equalsIgnoreCase(role)) {
            Long currentPersonId = currentAccount.getNguoi().getMaNguoi();
            if (hoSo.getBenhNhan() == null || !hoSo.getBenhNhan().getMaBenhNhan().equals(currentPersonId)) {
                throw new BusinessException("1009", "Bạn không có quyền truy cập kết quả xét nghiệm của bệnh nhân khác");
            }
        }

        return ketQuaCanLamSangRepository.findByPhienKham_HoSoBenhAn_MaHoSoOrderByMaKetQuaCanLamSangDesc(recordId)
                .stream()
                .map(this::mapToLabResponse)
                .toList();
    }

    private LabResultResponse mapToLabResponse(KetQuaCanLamSang kq) {
        Map<String, Object> subtypeDetails = new LinkedHashMap<>();
        if ("CAP".equalsIgnoreCase(kq.getLoaiKetQuaCanLamSang()) && kq.getChiTietCap() != null) {
            KetQuaCanLamSangCap cap = kq.getChiTietCap();
            subtypeDetails.put("lym", cap.getLym());
            subtypeDetails.put("neu", cap.getNeu());
            subtypeDetails.put("plt", cap.getPlt());
            subtypeDetails.put("tryptase_cap", cap.getTryptaseCap());
            subtypeDetails.put("tryptase_nen", cap.getTryptaseNen());
            subtypeDetails.put("nlr", cap.getNlr());
            subtypeDetails.put("plr", cap.getPlr());
        } else if ("MAN".equalsIgnoreCase(kq.getLoaiKetQuaCanLamSang()) && kq.getChiTietMan() != null) {
            KetQuaCanLamSangMan man = kq.getChiTietMan();
            subtypeDetails.put("test_huyet_thanh_tu_than", man.getTestHuyetThanhTuThan());
            subtypeDetails.put("ige_khang_tpo_ket_qua", man.getIgeKhangTpoKetQua());
            subtypeDetails.put("bat_ket_qua", man.getBatKetQua());
            subtypeDetails.put("ige_khang_il24_ket_qua", man.getIgeKhangIl24KetQua());
            subtypeDetails.put("asst_duong_kinh_mm", man.getAsstDuongKinhMm());
            subtypeDetails.put("eo", man.getEo());
            subtypeDetails.put("ba_bach_cau", man.getBaBachCau());
            subtypeDetails.put("anti_tpo", man.getAntiTpo());
            subtypeDetails.put("tsh", man.getTsh());
            subtypeDetails.put("ft4", man.getFt4());
            subtypeDetails.put("ft3", man.getFt3());
            subtypeDetails.put("mau_lang_1h", man.getMauLang1h());
            subtypeDetails.put("mau_lang_2h", man.getMauLang2h());
            subtypeDetails.put("ana_hep2", man.getAnaHep2());
            subtypeDetails.put("sieu_am_tuyen_giap", man.getSieuAmTuyenGiap());
        }

        return LabResultResponse.builder()
                .labId(kq.getMaKetQuaCanLamSang())
                .visitId(kq.getPhienKham().getMaPhienKham())
                .recordType(kq.getLoaiKetQuaCanLamSang())
                .wbc(kq.getWbc())
                .crp(kq.getCrp())
                .totalIge(kq.getIgeToanPhan())
                .otherTests(kq.getXetNghiemKhac())
                .note(kq.getCanLamSangKhacGhiChu())
                .performedAt(kq.getThoiDiemThucHien() != null ? kq.getThoiDiemThucHien().toString() : null)
                .subtypeDetails(subtypeDetails.isEmpty() ? null : subtypeDetails)
                .build();
    }
}
