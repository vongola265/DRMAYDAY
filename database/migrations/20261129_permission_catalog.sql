-- Named permissions for administrators to use when configuring additional endpoint rules.
-- This seed does not change the endpoint rules themselves.
INSERT INTO quyenhan (ten_quyen_han, mo_ta)
VALUES
    ('patient_directory_read', 'Tra cứu danh sách bệnh nhân'),
    ('patient_register', 'Tạo hồ sơ bệnh nhân tại cơ sở'),
    ('clinic_record_create', 'Lập bệnh án cho bệnh nhân tại cơ sở'),
    ('assigned_record_read', 'Xem nội dung bệnh án được phân công'),
    ('assigned_record_treat', 'Tiếp nhận và cập nhật bệnh án được phân công'),
    ('prescription_write', 'Kê đơn trong bệnh án được phân công'),
    ('lab_write', 'Chỉ định và ghi kết quả xét nghiệm'),
    ('owned_record_read', 'Xem bệnh án của mình'),
    ('owned_uas7_write', 'Ghi nhật ký UAS7 của mình'),
    ('assigned_uas7_read', 'Xem điểm UAS7 của bệnh án được phân công'),
    ('staff_accounts_manage', 'Quản lý tài khoản và điều chuyển nhân viên'),
    ('organization_manage', 'Quản lý chi nhánh, khoa và phòng khám'),
    ('forms_manage', 'Thiết kế và quản lý mẫu bệnh án')
ON CONFLICT (ten_quyen_han) DO NOTHING;

WITH defaults (roles, permissions) AS (
    VALUES
    (ARRAY['admin'], ARRAY['patient_directory_read', 'patient_register', 'staff_accounts_manage', 'organization_manage', 'forms_manage']),
    (ARRAY['bac_si','doctor'], ARRAY['patient_directory_read', 'patient_register', 'clinic_record_create', 'assigned_record_read',
        'assigned_record_treat', 'prescription_write', 'lab_write', 'assigned_uas7_read']),
    (ARRAY['dieu_duong','nurse'], ARRAY['patient_directory_read', 'patient_register', 'clinic_record_create']),
    (ARRAY['benh_nhan','patient'], ARRAY['owned_record_read', 'owned_uas7_write'])
), grantor AS (
    SELECT a.ma_nguoi FROM taikhoan a JOIN vaitro r ON r.ma_vai_tro=a.ma_vai_tro
    WHERE r.ten_vai_tro='admin' AND a.trang_thai_hoat_dong ORDER BY a.ma_tai_khoan LIMIT 1
)
INSERT INTO vaitroquyenhan (ma_vai_tro, ma_quyen_han, ma_nguoi_gan)
SELECT r.ma_vai_tro, p.ma_quyen_han, g.ma_nguoi
FROM defaults d JOIN vaitro r ON r.ten_vai_tro=ANY(d.roles)
JOIN quyenhan p ON p.ten_quyen_han=ANY(d.permissions) LEFT JOIN grantor g ON true
ON CONFLICT (ma_vai_tro, ma_quyen_han) DO NOTHING;

UPDATE vaitro
SET mo_ta_vai_tro='Tài khoản nhân viên kỹ thuật. Quyền bổ sung được cấp theo công việc.'
WHERE ten_vai_tro='ky_thuat_vien' AND coalesce(trim(mo_ta_vai_tro),'')='';
