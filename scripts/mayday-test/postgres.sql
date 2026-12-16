-- Chỉ áp dụng cho DB kiểm thử dựng mới cho mayday-test (run.sh tạo rồi xóa).
CREATE TABLE mayday_isolated_test_target (
    database_name text PRIMARY KEY CHECK (database_name = current_database())
);
INSERT INTO mayday_isolated_test_target VALUES (current_database());

-- Cơ sở và bác sĩ dùng chung cho fixture: bác sĩ mới được gán vào đây, mẫu bệnh án fixture do bác sĩ này tạo.
INSERT INTO chinhanh (ten_chi_nhanh, dia_chi) VALUES ('Cơ sở kiểm thử', 'Local API fixture');
INSERT INTO nguoi (ho_ten, so_dien_thoai) VALUES ('Bác sĩ fixture', '0399999999');
INSERT INTO nhanvien (ma_nhan_vien, ma_chi_nhanh)
SELECT ma_nguoi, (SELECT min(ma_chi_nhanh) FROM chinhanh) FROM nguoi WHERE so_dien_thoai='0399999999';
INSERT INTO taikhoan (ma_nguoi, ten_dang_nhap, mat_khau_ma_hoa, ma_vai_tro)
SELECT ma_nguoi, 'fixture_doctor', 'fixture-disabled', (SELECT ma_vai_tro FROM vaitro WHERE ten_vai_tro='bac_si')
FROM nguoi WHERE so_dien_thoai='0399999999';

-- Bộ câu hỏi sàng lọc đang dùng (DB chung bắt buộc phải có một bộ PHAN_LOAI ở trạng thái DANG_DUNG).
DO $$
DECLARE template bigint; part bigint; question bigint;
BEGIN
    INSERT INTO maubieu (ma_code, loai_mau, ten_mau) VALUES ('SANG_LOC_KIEM_THU', 'PHAN_LOAI', 'Sàng lọc mề đay')
    RETURNING ma_mau INTO template;
    INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) VALUES (template, 'Sàng lọc', 1) RETURNING ma_phan INTO part;
    INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, thu_tu)
    VALUES (template, part, 'THOI_GIAN_KEO_DAI', 'Các đợt mề đay kéo dài bao lâu?', 'CHON_MOT', 1) RETURNING ma_cau_hoi INTO question;
    INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
    VALUES (question, 'CHON_MOT', 'DUOI_6_TUAN', 'Dưới 6 tuần', 1), (question, 'CHON_MOT', 'TREN_6_TUAN', 'Từ 6 tuần trở lên', 2);
    INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, thu_tu)
    VALUES (template, part, 'PHU_MACH', 'Có phù mạch (sưng môi, mí mắt)?', 'CHON_MOT', 2) RETURNING ma_cau_hoi INTO question;
    INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
    VALUES (question, 'CHON_MOT', 'KHONG', 'Không', 1), (question, 'CHON_MOT', 'CO', 'Có', 2);
    INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, thu_tu)
    VALUES (template, part, 'MUC_DO_NGUA', 'Mức độ ngứa', 'CHON_MOT', 3) RETURNING ma_cau_hoi INTO question;
    INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
    VALUES (question, 'CHON_MOT', 'NHE', 'Nhẹ', 1), (question, 'CHON_MOT', 'NANG', 'Nặng', 2);
    PERFORM fn_phat_hanh_mau(template);
END $$;

-- Bộ test lớp đòi vai trò kỹ thuật viên; DB chung chỉ có 4 vai trò nên chỉ thêm trong DB kiểm thử.
INSERT INTO vaitro (ten_vai_tro, ten_hien_thi) VALUES ('ky_thuat_vien', 'Kỹ thuật viên');
