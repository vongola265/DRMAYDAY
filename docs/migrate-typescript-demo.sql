-- Sync Java-facing metadata after backend-integration.sql on the existing demo.
BEGIN;
SET LOCAL lock_timeout='5s';

WITH recent_visit AS (
    SELECT DISTINCT ON (ma_ho_so) ma_ho_so, ma_bac_si, ngay_kham, dan_do
    FROM public.phienkham
    ORDER BY ma_ho_so, lan_kham_thu DESC, ma_phien_kham DESC
)
UPDATE public.hosobenhan record
SET ma_bac_si=COALESCE(record.ma_bac_si, visit.ma_bac_si),
    thoi_diem_tiep_nhan=COALESCE(record.thoi_diem_tiep_nhan, visit.ngay_kham::timestamp),
    thoi_diem_hoan_thanh=CASE WHEN record.trang_thai='completed'
        THEN COALESCE(record.thoi_diem_hoan_thanh, visit.ngay_kham::timestamp)
        ELSE record.thoi_diem_hoan_thanh END,
    huong_xu_tri=COALESCE(record.huong_xu_tri, visit.dan_do)
FROM recent_visit visit
WHERE visit.ma_ho_so=record.ma_ho_so
  AND (record.ma_bac_si IS NULL OR record.thoi_diem_tiep_nhan IS NULL
       OR (record.trang_thai='completed' AND record.thoi_diem_hoan_thanh IS NULL)
       OR (record.huong_xu_tri IS NULL AND visit.dan_do IS NOT NULL));

INSERT INTO public.drmayday_templates(code_template,payload)
SELECT template->>'code_template',template
FROM drmayday_private.workspace workspace,
     jsonb_array_elements(workspace.state->'templates') template
WHERE workspace.id=1 AND NULLIF(template->>'code_template','') IS NOT NULL
ON CONFLICT (code_template) DO NOTHING;

INSERT INTO public.drmayday_templates(code_template,payload)
VALUES ('TMPL_DRMCAP','{"id":"TMPL_DRMCAP","code_template":"TMPL_DRMCAP","name":"Phiếu mề đay cấp","record_type":"CAP","is_active":"1","sections":[]}'),
       ('TMPL_DRMMAN','{"id":"TMPL_DRMMAN","code_template":"TMPL_DRMMAN","name":"Phiếu mề đay mạn","record_type":"MAN","is_active":"1","sections":[]}')
ON CONFLICT (code_template) DO NOTHING;

WITH bindings AS (
    SELECT entry.key AS record_id, template->>'code_template' AS code_template
    FROM drmayday_private.workspace workspace
    CROSS JOIN LATERAL jsonb_array_elements(workspace.state->'templates') template
    CROSS JOIN LATERAL jsonb_each_text(workspace.state->'recordTemplates') entry
    WHERE workspace.id=1 AND template->>'id'=entry.value
)
UPDATE public.hosobenhan record
SET ma_bieu_mau=bindings.code_template
FROM bindings
WHERE record.ma_ho_so::text=bindings.record_id
  AND record.ma_bieu_mau IS NULL AND bindings.code_template IS NOT NULL;

INSERT INTO public.drmayday_departments(id,name,branch_id,payload)
SELECT dept.ma_khoa_phong,dept.ten_khoa_phong,dept.ma_chi_nhanh,
       jsonb_build_object('id',dept.ma_khoa_phong,'name',dept.ten_khoa_phong,'branch_id',dept.ma_chi_nhanh,
                          'department_type',dept.loai_khoa,'description',dept.mo_ta)
FROM public.khoaphong dept
ON CONFLICT DO NOTHING;

SELECT setval(pg_get_serial_sequence('public.drmayday_departments','id'),
              GREATEST((SELECT COALESCE(max(id),1) FROM public.drmayday_departments),
                       (SELECT last_value FROM public.drmayday_departments_id_seq)),
              true);

INSERT INTO public.drmayday_staff_assignments(account_id,branch_id)
SELECT account.ma_tai_khoan, staff.ma_chi_nhanh
FROM public.taikhoan account JOIN public.nhanvien staff ON staff.ma_nhan_vien=account.ma_nguoi
ON CONFLICT (account_id) DO NOTHING;

COMMIT;
