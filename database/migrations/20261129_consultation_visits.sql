ALTER TABLE phienkham
    ADD COLUMN IF NOT EXISTS ly_do_kham text,
    ADD COLUMN IF NOT EXISTS chan_doan text;

ALTER TABLE drmayday_lab_requests
    ADD COLUMN IF NOT EXISTS visit_id bigint REFERENCES phienkham(ma_phien_kham) ON DELETE SET NULL;

-- The legacy record kept one set of notes. Only associate these with its latest physical visit.
WITH latest AS (
    SELECT DISTINCT ON (ma_ho_so) ma_ho_so, ma_phien_kham, ma_bac_si
    FROM phienkham ORDER BY ma_ho_so, lan_kham_thu DESC, ma_phien_kham DESC
)
UPDATE phienkham v SET ly_do_kham=r.ly_do_kham, chan_doan=r.chan_doan_xac_dinh,
    ngay_hen_tai_kham=COALESCE(v.ngay_hen_tai_kham,CASE WHEN r.ngay_hen_tai_kham >= v.ngay_kham THEN r.ngay_hen_tai_kham END)
FROM latest l JOIN hosobenhan r ON r.ma_ho_so=l.ma_ho_so AND r.ma_bac_si=l.ma_bac_si
WHERE v.ma_phien_kham=l.ma_phien_kham AND v.ly_do_kham IS NULL AND v.chan_doan IS NULL
  AND (r.ly_do_kham IS NOT NULL OR r.chan_doan_xac_dinh IS NOT NULL OR r.ngay_hen_tai_kham IS NOT NULL);

-- A result can identify the original session for a legacy request. Ambiguous historical links stay unset.
WITH known AS (
    SELECT COALESCE(q.group_id,q.id) AS group_id, MIN(k.ma_phien_kham) AS visit_id
    FROM drmayday_lab_requests q JOIN ketquacanlamsang k ON k.ma_ket_qua_can_lam_sang=q.result_id
    JOIN phienkham v ON v.ma_phien_kham=k.ma_phien_kham AND v.ma_ho_so=q.record_id
    GROUP BY COALESCE(q.group_id,q.id)
    HAVING COUNT(DISTINCT k.ma_phien_kham)=1
)
UPDATE drmayday_lab_requests q SET visit_id=known.visit_id
FROM known WHERE COALESCE(q.group_id,q.id)=known.group_id AND q.visit_id IS NULL;
