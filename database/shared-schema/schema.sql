--
-- PostgreSQL database dump
--

\restrict 2gmAZ3Q94fgaWVIUdg3r2oJxr8FoaVfHy7bihPJeigvkbWyeXCRZN8SUxoCypGQ

-- Dumped from database version 17.10
-- Dumped by pg_dump version 17.11 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: fn_bac_si_hien_tai(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_bac_si_hien_tai() RETURNS bigint
    LANGUAGE sql STABLE
    AS $$
    SELECT n.ma_nhan_vien FROM public.nhanvien n
    JOIN public.taikhoan t ON t.ma_nguoi=n.ma_nhan_vien
    JOIN public.vaitro v ON v.ma_vai_tro=t.ma_vai_tro
    WHERE t.trang_thai_hoat_dong AND v.ten_vai_tro='bac_si'
      AND n.ma_nhan_vien=NULLIF(current_setting('mayday.ma_nguoi',true),'')::bigint
$$;


--
-- Name: fn_bo_cau_hoi_phan_loai(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_bo_cau_hoi_phan_loai() RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
    SELECT public.fn_cau_truc_mau(m.ma_mau)
    FROM public.maubieu m
    WHERE m.loai_mau = 'PHAN_LOAI' AND m.trang_thai = 'DANG_DUNG';
$$;


--
-- Name: fn_cap_nhat_cha_kqcls(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_cap_nhat_cha_kqcls() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE public.ketquacanlamsang
    SET thoi_diem_cap_nhat = clock_timestamp()
    WHERE ma_ket_qua_can_lam_sang = NEW.ma_ket_qua_can_lam_sang;
    RETURN NEW;
END;
$$;


--
-- Name: fn_cap_nhat_thoi_gian(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_cap_nhat_thoi_gian() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_ARGV[0] = 'protect_tao' THEN
        NEW.thoi_diem_tao := OLD.thoi_diem_tao;
    END IF;
    NEW.thoi_diem_cap_nhat := clock_timestamp();
    RETURN NEW;
END;
$$;


--
-- Name: fn_cau_truc_mau(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_cau_truc_mau(p_ma_mau bigint) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
    SELECT jsonb_build_object(
        'ma_mau', m.ma_mau,
        'ma_code', m.ma_code,
        'phien_ban', m.phien_ban,
        'loai_mau', m.loai_mau,
        'ten_mau', m.ten_mau,
        'mo_ta', m.mo_ta,
        'trang_thai', m.trang_thai,
        'phan', coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'ma_phan', p.ma_phan,
                'tieu_de', p.tieu_de,
                'mo_ta', p.mo_ta,
                'cau_hoi', coalesce((
                    SELECT jsonb_agg(jsonb_build_object(
                        'ma_cau_hoi', q.ma_cau_hoi,
                        'ma_code', q.ma_code,
                        'noi_dung', q.noi_dung,
                        'loai', q.loai_cau_hoi,
                        'bat_buoc', q.bat_buoc,
                        'don_vi', q.don_vi,
                        'nho_nhat', q.gia_tri_nho_nhat,
                        'lon_nhat', q.gia_tri_lon_nhat,
                        'ma_code_cau_hoi_cha', qc.ma_code,
                        'dieu_kien_hien_thi', q.dieu_kien_hien_thi,
                        'lua_chon', coalesce((
                            SELECT jsonb_agg(jsonb_build_object(
                                'ma_code', l.ma_code, 'noi_dung', l.noi_dung
                            ) ORDER BY l.thu_tu)
                            FROM public.luachon l WHERE l.ma_cau_hoi = q.ma_cau_hoi
                        ), '[]'::JSONB)
                    ) ORDER BY q.thu_tu)
                    FROM public.cauhoi q
                    LEFT JOIN public.cauhoi qc ON qc.ma_cau_hoi = q.ma_cau_hoi_cha
                    WHERE q.ma_phan = p.ma_phan
                ), '[]'::JSONB)
            ) ORDER BY p.thu_tu)
            FROM public.phanmau p WHERE p.ma_mau = m.ma_mau
        ), '[]'::JSONB)
    )
    FROM public.maubieu m
    WHERE m.ma_mau = p_ma_mau AND (m.loai_mau <> 'BENH_AN' OR
        (public.fn_bac_si_hien_tai() IS NOT NULL AND
         (m.ma_nguoi_tao=public.fn_bac_si_hien_tai() OR
          (m.trang_thai='DANG_DUNG' AND m.pham_vi_chia_se='CONG_KHAI'))));
$$;


--
-- Name: fn_dang_ky_thiet_bi(bigint, text, text, text, text, bigint, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_dang_ky_thiet_bi(p_ma_tai_khoan bigint, p_ma_ung_dung text, p_nha_cung_cap text, p_token text, p_nen_tang text DEFAULT NULL::text, p_ma_phien bigint DEFAULT NULL::bigint, p_du_lieu_bo_sung jsonb DEFAULT NULL::jsonb) RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_ma_thiet_bi BIGINT;
    v_bay_gio     TIMESTAMPTZ;
BEGIN
    -- Thứ tự khóa: taikhoan -> phiendangnhap -> thietbinhanthongbao.
    -- FOR SHARE: lệnh khóa tài khoản / thu hồi phiên chạy đồng thời phải chờ đăng ký này
    -- commit rồi mới vô hiệu token, nên không lọt token sống của tài khoản/phiên vừa bị chặn.
    PERFORM 1 FROM public.taikhoan
    WHERE ma_tai_khoan = p_ma_tai_khoan AND trang_thai_hoat_dong
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tài khoản % không tồn tại hoặc đã bị khóa', p_ma_tai_khoan;
    END IF;

    IF p_ma_phien IS NOT NULL THEN
        PERFORM 1 FROM public.phiendangnhap
        WHERE ma_phien_dang_nhap = p_ma_phien
          AND ma_tai_khoan = p_ma_tai_khoan
          AND thoi_diem_thu_hoi IS NULL
          AND thoi_diem_het_han > clock_timestamp()
        FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Phiên % không thuộc tài khoản % hoặc đã hết hiệu lực', p_ma_phien, p_ma_tai_khoan;
        END IF;
    END IF;

    -- Hai lần đăng ký cùng một token được xếp hàng.
    PERFORM pg_advisory_xact_lock(hashtextextended(p_nha_cung_cap || ':' || p_token, 0));
    v_bay_gio := clock_timestamp();

    UPDATE public.thietbinhanthongbao
    SET ma_phien_dang_nhap = coalesce(p_ma_phien, ma_phien_dang_nhap),
        nen_tang           = coalesce(p_nen_tang, nen_tang),
        du_lieu_bo_sung    = coalesce(p_du_lieu_bo_sung, du_lieu_bo_sung)
    WHERE nha_cung_cap = p_nha_cung_cap
      AND token = p_token
      AND thoi_diem_vo_hieu IS NULL
      AND ma_tai_khoan = p_ma_tai_khoan
      AND ma_ung_dung = p_ma_ung_dung
    RETURNING ma_thiet_bi INTO v_ma_thiet_bi;
    IF FOUND THEN
        RETURN v_ma_thiet_bi;
    END IF;

    UPDATE public.thietbinhanthongbao
    SET thoi_diem_vo_hieu = v_bay_gio, ly_do_vo_hieu = 'CHUYEN_TAI_KHOAN'
    WHERE nha_cung_cap = p_nha_cung_cap AND token = p_token AND thoi_diem_vo_hieu IS NULL;

    INSERT INTO public.thietbinhanthongbao
        (ma_tai_khoan, ma_phien_dang_nhap, ma_ung_dung, nha_cung_cap, nen_tang, token,
         du_lieu_bo_sung, thoi_diem_tao, thoi_diem_cap_nhat)
    VALUES
        (p_ma_tai_khoan, p_ma_phien, p_ma_ung_dung, p_nha_cung_cap, p_nen_tang, p_token,
         p_du_lieu_bo_sung, v_bay_gio, v_bay_gio)
    RETURNING ma_thiet_bi INTO v_ma_thiet_bi;
    RETURN v_ma_thiet_bi;
END;
$$;


--
-- Name: fn_danh_dau_da_doc(bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_danh_dau_da_doc(p_ma_thong_bao bigint, p_ma_tai_khoan bigint) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE public.thongbao
    SET thoi_diem_doc = coalesce(thoi_diem_doc, clock_timestamp())
    WHERE ma_thong_bao = p_ma_thong_bao
      AND ma_tai_khoan = p_ma_tai_khoan
      AND thoi_diem_xoa IS NULL;
    RETURN FOUND;
END;
$$;


--
-- Name: fn_danh_dau_doc_tat_ca(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_danh_dau_doc_tat_ca(p_ma_tai_khoan bigint, p_ma_ung_dung text DEFAULT NULL::text) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_so INTEGER;
BEGIN
    UPDATE public.thongbao
    SET thoi_diem_doc = clock_timestamp()
    WHERE ma_tai_khoan = p_ma_tai_khoan
      AND thoi_diem_doc IS NULL
      AND thoi_diem_xoa IS NULL
      AND (p_ma_ung_dung IS NULL OR ma_ung_dung IS NULL OR ma_ung_dung = p_ma_ung_dung);
    GET DIAGNOSTICS v_so = ROW_COUNT;
    RETURN v_so;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: maubieu; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.maubieu (
    ma_mau bigint NOT NULL,
    ma_code character varying(50) NOT NULL,
    phien_ban integer DEFAULT 1 NOT NULL,
    loai_mau character varying(30) NOT NULL,
    ten_mau character varying(200) NOT NULL,
    mo_ta text,
    trang_thai character varying(20) DEFAULT 'NHAP'::character varying NOT NULL,
    ma_nguoi_tao bigint,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_phat_hanh timestamp with time zone,
    pham_vi_chia_se character varying(12),
    CONSTRAINT ck_mau_ba_chu CHECK (
CASE
    WHEN ((loai_mau)::text = 'BENH_AN'::text) THEN ((ma_nguoi_tao IS NOT NULL) AND (pham_vi_chia_se IS NOT NULL) AND ((pham_vi_chia_se)::text = ANY ((ARRAY['RIENG_TU'::character varying, 'CONG_KHAI'::character varying])::text[])))
    ELSE (pham_vi_chia_se IS NULL)
END),
    CONSTRAINT ck_mau_bieu_code CHECK (((ma_code)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_mau_bieu_phat_hanh CHECK (((((trang_thai)::text = 'NHAP'::text) AND (thoi_diem_phat_hanh IS NULL)) OR (((trang_thai)::text <> 'NHAP'::text) AND (thoi_diem_phat_hanh >= thoi_diem_tao)))),
    CONSTRAINT ck_mau_bieu_phien_ban CHECK ((phien_ban >= 1)),
    CONSTRAINT ck_mau_bieu_ten CHECK ((btrim((ten_mau)::text) <> ''::text)),
    CONSTRAINT ck_mau_bieu_thoi_gian CHECK ((thoi_diem_cap_nhat >= thoi_diem_tao)),
    CONSTRAINT ck_mau_bieu_trang_thai CHECK (((trang_thai)::text = ANY ((ARRAY['NHAP'::character varying, 'DANG_DUNG'::character varying, 'NGUNG_DUNG'::character varying])::text[])))
);


--
-- Name: fn_danh_sach_mau_benh_an(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_danh_sach_mau_benh_an() RETURNS SETOF public.maubieu
    LANGUAGE sql STABLE
    AS $$
    SELECT m.* FROM public.maubieu m
    WHERE m.loai_mau='BENH_AN' AND public.fn_bac_si_hien_tai() IS NOT NULL
      AND (m.ma_nguoi_tao=public.fn_bac_si_hien_tai()
        OR (m.trang_thai='DANG_DUNG' AND m.pham_vi_chia_se='CONG_KHAI'))
    ORDER BY m.ma_code,m.phien_ban DESC
$$;


--
-- Name: fn_dat_lai_mat_khau(text, bytea, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_dat_lai_mat_khau(p_ten_dang_nhap text, p_ma_hash bytea, p_mat_khau_moi_ma_hoa text) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_ket_qua  TEXT;
    v_tai_khoan BIGINT;
BEGIN
    IF p_mat_khau_moi_ma_hoa IS NULL OR btrim(p_mat_khau_moi_ma_hoa) = '' THEN
        RAISE EXCEPTION 'Thiếu mật khẩu mới (đã băm)';
    END IF;

    SELECT x.ket_qua, x.ma_tai_khoan_kq INTO v_ket_qua, v_tai_khoan
    FROM public.fn_xac_minh_ma_khoi_phuc(p_ten_dang_nhap, p_ma_hash, TRUE) x;
    IF v_ket_qua <> 'OK' THEN
        RETURN v_ket_qua;
    END IF;

    UPDATE public.taikhoan SET mat_khau_ma_hoa = p_mat_khau_moi_ma_hoa
    WHERE ma_tai_khoan = v_tai_khoan;
    RETURN 'OK';
END;
$$;


--
-- Name: fn_doc_cau_tra_loi(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_doc_cau_tra_loi(p_ma_phieu bigint) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
    SELECT coalesce(jsonb_object_agg(q.ma_code,
        CASE q.loai_cau_hoi
            WHEN 'CHU'      THEN to_jsonb(c.gia_tri_chu)
            WHEN 'SO'       THEN to_jsonb(c.gia_tri_so)
            WHEN 'NGAY'     THEN to_jsonb(c.gia_tri_ngay)
            WHEN 'CO_KHONG' THEN to_jsonb(c.gia_tri_co_khong)
            WHEN 'CHON_MOT' THEN to_jsonb(l.ma_code)
            WHEN 'CHON_NHIEU' THEN (
                SELECT jsonb_agg(l2.ma_code ORDER BY l2.thu_tu)
                FROM public.cautraloiluachon x
                JOIN public.luachon l2 ON l2.ma_lua_chon = x.ma_lua_chon
                WHERE x.ma_cau_tra_loi = c.ma_cau_tra_loi
            )
        END), '{}'::JSONB)
    FROM public.cautraloi c
    JOIN public.cauhoi q ON q.ma_cau_hoi = c.ma_cau_hoi
    LEFT JOIN public.luachon l ON l.ma_lua_chon = c.ma_lua_chon
    WHERE c.ma_phieu = p_ma_phieu;
$$;


--
-- Name: fn_don_dep_ma_khoi_phuc(interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_don_dep_ma_khoi_phuc(p_giu_lai interval DEFAULT '30 days'::interval) RETURNS integer
    LANGUAGE sql
    AS $$
    WITH da_xoa AS (
        DELETE FROM public.makhoiphuc
        WHERE thoi_diem_tao < clock_timestamp() - greatest(p_giu_lai, INTERVAL '1 hour')
        RETURNING 1
    )
    SELECT count(*)::INTEGER FROM da_xoa;
$$;


--
-- Name: fn_don_dep_refresh_token(interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_don_dep_refresh_token(p_giu_lai interval DEFAULT '7 days'::interval) RETURNS integer
    LANGUAGE sql
    AS $$
    WITH da_xoa AS (
        DELETE FROM public.refreshtoken r
        USING public.phiendangnhap p
        WHERE p.ma_phien_dang_nhap = r.ma_phien_dang_nhap
          AND (p.thoi_diem_thu_hoi < clock_timestamp() - p_giu_lai
               OR p.thoi_diem_het_han < clock_timestamp() - p_giu_lai)
        RETURNING 1
    )
    SELECT count(*)::INTEGER FROM da_xoa;
$$;


--
-- Name: fn_don_dep_thiet_bi(interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_don_dep_thiet_bi(p_giu_lai interval DEFAULT '90 days'::interval) RETURNS integer
    LANGUAGE sql
    AS $$
    WITH da_xoa AS (
        DELETE FROM public.thietbinhanthongbao
        WHERE thoi_diem_vo_hieu < clock_timestamp() - p_giu_lai
        RETURNING 1
    )
    SELECT count(*)::INTEGER FROM da_xoa;
$$;


--
-- Name: fn_don_dep_thong_bao(interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_don_dep_thong_bao(p_giu_lai interval DEFAULT '90 days'::interval) RETURNS integer
    LANGUAGE sql
    AS $$
    WITH da_xoa AS (
        DELETE FROM public.thongbao
        WHERE thoi_diem_xoa < clock_timestamp() - p_giu_lai
        RETURNING 1
    )
    SELECT count(*)::INTEGER FROM da_xoa;
$$;


--
-- Name: fn_ghi_ket_qua_chi_dinh(bigint, bigint, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_ghi_ket_qua_chi_dinh(p_ma_chi_dinh bigint, p_ma_ket_qua bigint, p_ds_ma text[] DEFAULT NULL::text[]) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_trang_thai  TEXT;
    v_khong_co    TEXT;
    v_so          INTEGER;
BEGIN
    SELECT trang_thai INTO v_trang_thai
    FROM public.chidinhcanlamsang WHERE ma_chi_dinh = p_ma_chi_dinh FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không có phiếu chỉ định %', p_ma_chi_dinh;
    END IF;
    IF v_trang_thai = 'HUY' THEN
        RAISE EXCEPTION 'Phiếu chỉ định % đã hủy', p_ma_chi_dinh;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.ketquacanlamsang WHERE ma_ket_qua_can_lam_sang = p_ma_ket_qua) THEN
        RAISE EXCEPTION 'Không có phiếu kết quả %', p_ma_ket_qua;
    END IF;

    IF p_ds_ma IS NOT NULL THEN
        SELECT string_agg(DISTINCT x.ma, ', ') INTO v_khong_co
        FROM unnest(p_ds_ma) AS x(ma)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.chitietchidinhcanlamsang i
            WHERE i.ma_chi_dinh = p_ma_chi_dinh AND i.ma_can_lam_sang = x.ma AND i.trang_thai <> 'HUY'
        );
        IF v_khong_co IS NOT NULL THEN
            RAISE EXCEPTION 'Mục không có trong phiếu % (hoặc đã hủy): %', p_ma_chi_dinh, v_khong_co;
        END IF;
    END IF;

    UPDATE public.chitietchidinhcanlamsang
    SET trang_thai = 'CO_KET_QUA',
        ma_ket_qua_can_lam_sang = p_ma_ket_qua,
        thoi_diem_co_ket_qua = clock_timestamp()
    WHERE ma_chi_dinh = p_ma_chi_dinh
      AND trang_thai <> 'HUY'
      AND ((p_ds_ma IS NULL AND trang_thai = 'CHO_KET_QUA') OR ma_can_lam_sang = ANY (p_ds_ma));
    GET DIAGNOSTICS v_so = ROW_COUNT;
    RETURN v_so;
END;
$$;


--
-- Name: fn_go_thiet_bi(text, text, text, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_go_thiet_bi(p_nha_cung_cap text, p_token text, p_ly_do text DEFAULT 'TOKEN_HET_HIEU_LUC'::text, p_ma_tai_khoan bigint DEFAULT NULL::bigint) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_so INTEGER;
BEGIN
    IF p_ly_do IS NULL OR p_ly_do NOT IN ('TOKEN_HET_HIEU_LUC', 'NGUOI_DUNG_TAT', 'DANG_XUAT') THEN
        RAISE EXCEPTION 'Lý do % không dùng để gỡ token thủ công', p_ly_do;
    END IF;
    UPDATE public.thietbinhanthongbao
    SET thoi_diem_vo_hieu = clock_timestamp(), ly_do_vo_hieu = p_ly_do
    WHERE nha_cung_cap = p_nha_cung_cap
      AND token = p_token
      AND thoi_diem_vo_hieu IS NULL
      AND (p_ma_tai_khoan IS NULL OR ma_tai_khoan = p_ma_tai_khoan);
    GET DIAGNOSTICS v_so = ROW_COUNT;
    RETURN v_so;
END;
$$;


--
-- Name: fn_hosobenhan_thong_tin_huy(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_hosobenhan_thong_tin_huy() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.trang_thai = 'cancelled' THEN
        IF TG_OP = 'INSERT' OR OLD.trang_thai IS DISTINCT FROM 'cancelled' THEN
            NEW.thoi_diem_huy := coalesce(NEW.thoi_diem_huy, clock_timestamp());
        END IF;
    ELSIF TG_OP = 'UPDATE' AND OLD.trang_thai = 'cancelled' THEN
        NEW.thoi_diem_huy := NULL;
        NEW.ma_nguoi_huy := NULL;
        NEW.ly_do_huy := NULL;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_huy_chi_dinh(bigint, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_huy_chi_dinh(p_ma_chi_dinh bigint, p_ma_nguoi_huy bigint, p_ly_do text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_trang_thai TEXT;
BEGIN
    IF p_ma_nguoi_huy IS NULL THEN
        RAISE EXCEPTION 'Phải ghi nhận người hủy chỉ định';
    END IF;
    SELECT trang_thai INTO v_trang_thai
    FROM public.chidinhcanlamsang WHERE ma_chi_dinh = p_ma_chi_dinh FOR UPDATE;
    IF NOT FOUND OR v_trang_thai = 'HUY' THEN
        RETURN FALSE;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.chitietchidinhcanlamsang
        WHERE ma_chi_dinh = p_ma_chi_dinh AND trang_thai = 'CO_KET_QUA'
    ) THEN
        RAISE EXCEPTION 'Phiếu % đã có kết quả; hãy hủy từng mục còn chờ bằng fn_huy_muc_chi_dinh', p_ma_chi_dinh;
    END IF;

    -- Hủy phiếu trước để tính lại trạng thái không ghi đè HUY.
    UPDATE public.chidinhcanlamsang
    SET trang_thai = 'HUY', thoi_diem_huy = clock_timestamp(),
        ma_nguoi_huy = p_ma_nguoi_huy, ly_do_huy = nullif(btrim(p_ly_do), '')
    WHERE ma_chi_dinh = p_ma_chi_dinh;
    UPDATE public.chitietchidinhcanlamsang SET trang_thai = 'HUY'
    WHERE ma_chi_dinh = p_ma_chi_dinh AND trang_thai = 'CHO_KET_QUA';
    RETURN TRUE;
END;
$$;


--
-- Name: fn_huy_ho_so(bigint, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_huy_ho_so(p_ma_ho_so bigint, p_ma_nguoi_huy bigint, p_ly_do text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF p_ma_nguoi_huy IS NULL THEN
        RAISE EXCEPTION 'Phải ghi nhận người hủy hồ sơ';
    END IF;
    UPDATE public.hosobenhan
    SET trang_thai    = 'cancelled',
        thoi_diem_huy = clock_timestamp(),
        ma_nguoi_huy  = p_ma_nguoi_huy,
        ly_do_huy     = nullif(btrim(p_ly_do), '')
    WHERE ma_ho_so = p_ma_ho_so AND trang_thai <> 'cancelled';
    RETURN FOUND;
END;
$$;


--
-- Name: fn_huy_muc_chi_dinh(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_huy_muc_chi_dinh(p_ma_chi_dinh bigint, p_ma_can_lam_sang text) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
    PERFORM 1 FROM public.chidinhcanlamsang
    WHERE ma_chi_dinh = p_ma_chi_dinh AND trang_thai <> 'HUY' FOR UPDATE;
    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.chitietchidinhcanlamsang
        WHERE ma_chi_dinh = p_ma_chi_dinh AND ma_can_lam_sang = p_ma_can_lam_sang AND trang_thai = 'CHO_KET_QUA'
    ) THEN
        RETURN FALSE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.chitietchidinhcanlamsang
        WHERE ma_chi_dinh = p_ma_chi_dinh AND ma_can_lam_sang <> p_ma_can_lam_sang AND trang_thai <> 'HUY'
    ) THEN
        RAISE EXCEPTION 'Mục % là mục cuối cùng của phiếu %; hãy hủy cả phiếu bằng fn_huy_chi_dinh',
            p_ma_can_lam_sang, p_ma_chi_dinh;
    END IF;

    UPDATE public.chitietchidinhcanlamsang SET trang_thai = 'HUY'
    WHERE ma_chi_dinh = p_ma_chi_dinh AND ma_can_lam_sang = p_ma_can_lam_sang;
    RETURN TRUE;
END;
$$;


--
-- Name: fn_kiem_tra_cau_bat_buoc(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_kiem_tra_cau_bat_buoc(p_ma_phieu bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_thieu TEXT;
BEGIN
    SELECT string_agg(q.ma_code, ', ' ORDER BY ph.thu_tu, q.thu_tu) INTO v_thieu
    FROM public.phieutraloi p
    JOIN public.cauhoi q ON q.ma_mau = p.ma_mau
    JOIN public.phanmau ph ON ph.ma_phan = q.ma_phan
    WHERE p.ma_phieu = p_ma_phieu
      AND q.bat_buoc
      AND q.ma_cau_hoi_cha IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM public.cautraloi c
          WHERE c.ma_phieu = p_ma_phieu
            AND c.ma_cau_hoi = q.ma_cau_hoi
            AND (q.loai_cau_hoi <> 'CHON_NHIEU' OR EXISTS (
                SELECT 1 FROM public.cautraloiluachon x WHERE x.ma_cau_tra_loi = c.ma_cau_tra_loi
            ))
      );
    IF v_thieu IS NOT NULL THEN
        RAISE EXCEPTION 'Chưa trả lời câu bắt buộc: %', v_thieu;
    END IF;
END;
$$;


--
-- Name: fn_kiem_tra_ma_khoi_phuc(text, bytea); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_kiem_tra_ma_khoi_phuc(p_ten_dang_nhap text, p_ma_hash bytea) RETURNS text
    LANGUAGE sql
    AS $$
    SELECT ket_qua FROM public.fn_xac_minh_ma_khoi_phuc(p_ten_dang_nhap, p_ma_hash, FALSE);
$$;


--
-- Name: fn_kiem_tra_mau_con_nhap(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_kiem_tra_mau_con_nhap(p_ma_mau bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE m public.maubieu%ROWTYPE;
BEGIN
    SELECT * INTO m FROM public.maubieu WHERE ma_mau=p_ma_mau FOR SHARE;
    IF m.trang_thai <> 'NHAP' THEN
        RAISE EXCEPTION 'Mẫu % đã phát hành, không sửa nội dung được; hãy tạo phiên bản mới', p_ma_mau;
    END IF;
    IF m.loai_mau='BENH_AN' AND m.ma_nguoi_tao IS DISTINCT FROM public.fn_bac_si_hien_tai() THEN
        RAISE EXCEPTION 'Chỉ tác giả được sửa nội dung' USING ERRCODE='42501';
    END IF;
END $$;


--
-- Name: fn_kiem_tra_quyen_thu_hoi(bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_kiem_tra_quyen_thu_hoi(p_ma_tai_khoan bigint, p_ma_nguoi_thu_hoi bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF p_ma_nguoi_thu_hoi IS NULL THEN
        RAISE EXCEPTION 'Thu hồi thủ công phải ghi nhận người thu hồi';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.taikhoan
        WHERE ma_tai_khoan = p_ma_tai_khoan AND ma_nguoi = p_ma_nguoi_thu_hoi
    ) THEN
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.taikhoan t
        JOIN public.vaitroquyenhan vq ON vq.ma_vai_tro = t.ma_vai_tro
        JOIN public.quyenhan q ON q.ma_quyen_han = vq.ma_quyen_han
        WHERE t.ma_nguoi = p_ma_nguoi_thu_hoi
          AND t.trang_thai_hoat_dong
          AND q.ten_quyen_han = 'THU_HOI_PHIEN_DANG_NHAP'
    ) THEN
        RAISE EXCEPTION 'Người % không có quyền thu hồi phiên của tài khoản %',
            p_ma_nguoi_thu_hoi, p_ma_tai_khoan;
    END IF;
END;
$$;


--
-- Name: fn_lam_moi_refresh_token(bytea, bytea, inet, interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_lam_moi_refresh_token(p_hash_cu bytea, p_hash_moi bytea, p_ip inet DEFAULT NULL::inet, p_an_han interval DEFAULT '00:00:30'::interval) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_token     public.refreshtoken%ROWTYPE;
    v_phien     public.phiendangnhap%ROWTYPE;
    v_thoi_han  INTERVAL;
    v_ma_truoc  BIGINT;
    v_bay_gio   TIMESTAMPTZ := clock_timestamp();
BEGIN
    SELECT p.* INTO v_phien
    FROM public.phiendangnhap p
    WHERE p.ma_phien_dang_nhap = (
        SELECT r.ma_phien_dang_nhap FROM public.refreshtoken r
        WHERE r.token_hash = p_hash_cu
    )
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'KHONG_HOP_LE';
    END IF;

    SELECT * INTO v_token FROM public.refreshtoken WHERE token_hash = p_hash_cu;
    IF NOT FOUND THEN
        RETURN 'KHONG_HOP_LE';
    END IF;

    IF v_phien.thoi_diem_thu_hoi IS NOT NULL THEN
        RETURN 'DA_THU_HOI';
    END IF;

    SELECT v.thoi_han_refresh_token INTO v_thoi_han
    FROM public.taikhoan t
    JOIN public.vaitro v ON v.ma_vai_tro = t.ma_vai_tro
    WHERE t.ma_tai_khoan = v_phien.ma_tai_khoan AND t.trang_thai_hoat_dong;
    IF NOT FOUND THEN
        RETURN 'DA_THU_HOI';
    END IF;

    IF v_phien.thoi_diem_het_han <= v_bay_gio THEN
        RETURN 'HET_HAN';
    END IF;

    IF v_token.thoi_diem_da_su_dung IS NULL THEN
        IF v_token.thoi_diem_het_han <= v_bay_gio THEN
            RETURN 'HET_HAN';
        END IF;
        UPDATE public.refreshtoken SET thoi_diem_da_su_dung = v_bay_gio
        WHERE ma_refresh_token = v_token.ma_refresh_token;
        v_ma_truoc := v_token.ma_refresh_token;
    ELSE
        SELECT ma_refresh_token INTO v_ma_truoc
        FROM public.refreshtoken
        WHERE ma_token_truoc = v_token.ma_refresh_token
          AND thoi_diem_da_su_dung IS NULL;

        IF v_ma_truoc IS NOT NULL
           AND v_bay_gio - v_token.thoi_diem_da_su_dung <= p_an_han THEN
            UPDATE public.refreshtoken SET thoi_diem_da_su_dung = v_bay_gio
            WHERE ma_refresh_token = v_ma_truoc;
        ELSE
            UPDATE public.phiendangnhap
            SET thoi_diem_thu_hoi = v_bay_gio, ly_do_thu_hoi = 'TAI_SU_DUNG'
            WHERE ma_phien_dang_nhap = v_phien.ma_phien_dang_nhap;
            RETURN 'TAI_SU_DUNG';
        END IF;
    END IF;

    INSERT INTO public.refreshtoken
        (ma_phien_dang_nhap, ma_token_truoc, token_hash, thoi_diem_het_han)
    VALUES
        (v_phien.ma_phien_dang_nhap, v_ma_truoc, p_hash_moi,
         LEAST(v_bay_gio + v_thoi_han, v_phien.thoi_diem_het_han));

    UPDATE public.phiendangnhap
    SET thoi_diem_hoat_dong_cuoi = v_bay_gio,
        dia_chi_ip_cuoi = coalesce(p_ip, dia_chi_ip_cuoi)
    WHERE ma_phien_dang_nhap = v_phien.ma_phien_dang_nhap;

    RETURN 'OK';
END;
$$;


--
-- Name: fn_luu_cau_tra_loi(bigint, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_luu_cau_tra_loi(p_ma_phieu bigint, p_tra_loi jsonb) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_phieu          public.phieutraloi%ROWTYPE;
    v_cau_hoi        public.cauhoi%ROWTYPE;
    r                RECORD;
    v_kieu_can       TEXT;
    v_ma_lua_chon    BIGINT;
    v_ma_cau_tra_loi BIGINT;
    v_so_cau         INTEGER := 0;
BEGIN
    IF p_tra_loi IS NULL OR jsonb_typeof(p_tra_loi) <> 'object' THEN
        RAISE EXCEPTION 'Câu trả lời phải là JSON object {"MA_CAU_HOI": giá trị}';
    END IF;

    SELECT * INTO v_phieu FROM public.phieutraloi WHERE ma_phieu = p_ma_phieu FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không có phiếu %', p_ma_phieu;
    END IF;
    IF v_phieu.trang_thai <> 'DANG_TRA_LOI' THEN
        RAISE EXCEPTION 'Phiếu % đã nộp, không sửa câu trả lời được', p_ma_phieu;
    END IF;

    FOR r IN SELECT key, value FROM jsonb_each(p_tra_loi) LOOP
        SELECT * INTO v_cau_hoi
        FROM public.cauhoi
        WHERE ma_mau = v_phieu.ma_mau AND ma_code = r.key;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Câu hỏi % không thuộc mẫu của phiếu', r.key;
        END IF;

        v_so_cau := v_so_cau + 1;
        IF jsonb_typeof(r.value) = 'null' THEN
            DELETE FROM public.cautraloi
            WHERE ma_phieu = p_ma_phieu AND ma_cau_hoi = v_cau_hoi.ma_cau_hoi;
            CONTINUE;
        END IF;

        v_kieu_can := CASE v_cau_hoi.loai_cau_hoi
            WHEN 'SO' THEN 'number'
            WHEN 'CO_KHONG' THEN 'boolean'
            WHEN 'CHON_NHIEU' THEN 'array'
            ELSE 'string'
        END;
        IF jsonb_typeof(r.value) <> v_kieu_can THEN
            RAISE EXCEPTION 'Câu % (loại %) cần giá trị kiểu %, nhận %',
                r.key, v_cau_hoi.loai_cau_hoi, v_kieu_can, jsonb_typeof(r.value);
        END IF;

        v_ma_lua_chon := NULL;
        IF v_cau_hoi.loai_cau_hoi = 'CHON_MOT' THEN
            SELECT ma_lua_chon INTO v_ma_lua_chon
            FROM public.luachon
            WHERE ma_cau_hoi = v_cau_hoi.ma_cau_hoi AND ma_code = r.value #>> '{}';
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Lựa chọn % không thuộc câu %', r.value #>> '{}', r.key;
            END IF;
        ELSIF v_cau_hoi.loai_cau_hoi = 'CHON_NHIEU' THEN
            IF jsonb_array_length(r.value) = 0 THEN
                RAISE EXCEPTION 'Câu % cần ít nhất một lựa chọn; gửi null để xóa câu trả lời', r.key;
            END IF;
            IF EXISTS (
                SELECT 1 FROM jsonb_array_elements(r.value) e(gia_tri)
                WHERE jsonb_typeof(e.gia_tri) <> 'string'
                   OR NOT EXISTS (
                       SELECT 1 FROM public.luachon l
                       WHERE l.ma_cau_hoi = v_cau_hoi.ma_cau_hoi AND l.ma_code = e.gia_tri #>> '{}'
                   )
            ) THEN
                RAISE EXCEPTION 'Câu % có lựa chọn không hợp lệ: %', r.key, r.value;
            END IF;
        END IF;

        INSERT INTO public.cautraloi
            (ma_phieu, ma_cau_hoi, gia_tri_chu, gia_tri_so, gia_tri_ngay, gia_tri_co_khong, ma_lua_chon)
        VALUES (
            p_ma_phieu,
            v_cau_hoi.ma_cau_hoi,
            CASE WHEN v_cau_hoi.loai_cau_hoi = 'CHU' THEN r.value #>> '{}' END,
            CASE WHEN v_cau_hoi.loai_cau_hoi = 'SO' THEN (r.value #>> '{}')::NUMERIC END,
            CASE WHEN v_cau_hoi.loai_cau_hoi = 'NGAY' THEN (r.value #>> '{}')::DATE END,
            CASE WHEN v_cau_hoi.loai_cau_hoi = 'CO_KHONG' THEN (r.value #>> '{}')::BOOLEAN END,
            v_ma_lua_chon
        )
        ON CONFLICT (ma_phieu, ma_cau_hoi) DO UPDATE
        SET gia_tri_chu      = EXCLUDED.gia_tri_chu,
            gia_tri_so       = EXCLUDED.gia_tri_so,
            gia_tri_ngay     = EXCLUDED.gia_tri_ngay,
            gia_tri_co_khong = EXCLUDED.gia_tri_co_khong,
            ma_lua_chon      = EXCLUDED.ma_lua_chon
        RETURNING ma_cau_tra_loi INTO v_ma_cau_tra_loi;

        IF v_cau_hoi.loai_cau_hoi = 'CHON_NHIEU' THEN
            DELETE FROM public.cautraloiluachon WHERE ma_cau_tra_loi = v_ma_cau_tra_loi;
            INSERT INTO public.cautraloiluachon (ma_cau_tra_loi, ma_lua_chon)
            SELECT DISTINCT v_ma_cau_tra_loi, l.ma_lua_chon
            FROM jsonb_array_elements_text(r.value) e(ma_code)
            JOIN public.luachon l
              ON l.ma_cau_hoi = v_cau_hoi.ma_cau_hoi AND l.ma_code = e.ma_code;
        END IF;
    END LOOP;

    RETURN v_so_cau;
END;
$$;


--
-- Name: fn_nop_phieu(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_nop_phieu(p_ma_phieu bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_phieu public.phieutraloi%ROWTYPE;
BEGIN
    SELECT * INTO v_phieu FROM public.phieutraloi WHERE ma_phieu = p_ma_phieu FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không có phiếu %', p_ma_phieu;
    END IF;
    IF v_phieu.trang_thai <> 'DANG_TRA_LOI' THEN
        RAISE EXCEPTION 'Phiếu % đã nộp', p_ma_phieu;
    END IF;
    IF v_phieu.loai_mau = 'PHAN_LOAI' THEN
        RAISE EXCEPTION 'Phiếu phân loại phải nộp bằng fn_nop_phieu_phan_loai (kèm kết quả gợi ý)';
    END IF;
    PERFORM public.fn_kiem_tra_cau_bat_buoc(p_ma_phieu);

    UPDATE public.phieutraloi
    SET trang_thai = 'DA_NOP', thoi_diem_nop = clock_timestamp()
    WHERE ma_phieu = p_ma_phieu;
END;
$$;


--
-- Name: fn_nop_phieu_phan_loai(bigint, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_nop_phieu_phan_loai(p_ma_phieu bigint, p_ket_qua_goi_y text, p_phien_ban_quy_tac text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_phieu public.phieutraloi%ROWTYPE;
BEGIN
    IF p_ket_qua_goi_y IS NULL OR p_phien_ban_quy_tac IS NULL THEN
        RAISE EXCEPTION 'Phiếu phân loại cần kết quả gợi ý (CAP/MAN) và phiên bản quy tắc';
    END IF;
    SELECT * INTO v_phieu FROM public.phieutraloi WHERE ma_phieu = p_ma_phieu FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không có phiếu %', p_ma_phieu;
    END IF;
    IF v_phieu.trang_thai <> 'DANG_TRA_LOI' THEN
        RAISE EXCEPTION 'Phiếu % đã nộp', p_ma_phieu;
    END IF;
    IF v_phieu.loai_mau <> 'PHAN_LOAI' THEN
        RAISE EXCEPTION 'Phiếu % không phải phiếu phân loại; dùng fn_nop_phieu', p_ma_phieu;
    END IF;
    PERFORM public.fn_kiem_tra_cau_bat_buoc(p_ma_phieu);

    -- Đổi trạng thái trước, ghi bảng con sau: ràng buộc "phải có bảng con" được kiểm khi COMMIT.
    SET CONSTRAINTS public.fk_phieu_tra_loi_phan_loai DEFERRED;
    UPDATE public.phieutraloi
    SET trang_thai = 'DA_NOP', thoi_diem_nop = clock_timestamp()
    WHERE ma_phieu = p_ma_phieu;
    INSERT INTO public.phieuphanloai (ma_phieu, ket_qua_goi_y, phien_ban_quy_tac)
    VALUES (p_ma_phieu, p_ket_qua_goi_y, p_phien_ban_quy_tac);
END;
$$;


--
-- Name: fn_phat_hanh_mau(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_phat_hanh_mau(p_ma_mau bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_mau public.maubieu%ROWTYPE;
BEGIN
    SELECT * INTO v_mau FROM public.maubieu WHERE ma_mau = p_ma_mau FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không có mẫu %', p_ma_mau;
    END IF;
    IF v_mau.trang_thai <> 'NHAP' THEN
        RAISE EXCEPTION 'Mẫu % không ở trạng thái NHAP', p_ma_mau;
    END IF;

    UPDATE public.maubieu SET trang_thai = 'NGUNG_DUNG'
    WHERE trang_thai = 'DANG_DUNG'
      AND (ma_code = v_mau.ma_code
           OR (v_mau.loai_mau = 'PHAN_LOAI' AND loai_mau = 'PHAN_LOAI'));

    UPDATE public.maubieu SET trang_thai = 'DANG_DUNG' WHERE ma_mau = p_ma_mau;
END;
$$;


--
-- Name: fn_phien_con_hieu_luc(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_phien_con_hieu_luc(p_ma_phien bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.phiendangnhap p
        JOIN public.taikhoan t ON t.ma_tai_khoan = p.ma_tai_khoan
        WHERE p.ma_phien_dang_nhap = p_ma_phien
          AND p.thoi_diem_thu_hoi IS NULL
          AND p.thoi_diem_het_han > clock_timestamp()
          AND t.trang_thai_hoat_dong
    );
$$;


--
-- Name: fn_sao_chep_mau_benh_an(bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_sao_chep_mau_benh_an(p_nguon bigint, p_ma_moi text DEFAULT NULL::text) RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
    m public.maubieu%ROWTYPE;
    bs bigint := public.fn_bac_si_hien_tai();
    dich bigint;
    pb integer := 1;
BEGIN
    SELECT * INTO m FROM public.maubieu WHERE ma_mau=p_nguon AND loai_mau='BENH_AN' FOR SHARE;
    IF NOT FOUND OR bs IS NULL OR (bs<>m.ma_nguoi_tao AND
          (p_ma_moi IS NULL OR m.trang_thai<>'DANG_DUNG' OR m.pham_vi_chia_se<>'CONG_KHAI')) THEN
        RAISE EXCEPTION 'Không có quyền sao chép mẫu' USING ERRCODE='42501';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(p_ma_moi,m.ma_code),1512));
    IF p_ma_moi IS NULL THEN
        SELECT max(phien_ban)+1 INTO pb FROM public.maubieu WHERE ma_code=m.ma_code;
    ELSIF EXISTS (SELECT FROM public.maubieu WHERE ma_code=p_ma_moi) THEN
        RAISE EXCEPTION 'Bản sao phải có mã mới';
    END IF;
    INSERT INTO public.maubieu(ma_code,phien_ban,loai_mau,ten_mau,mo_ta,ma_nguoi_tao)
    VALUES (coalesce(p_ma_moi,m.ma_code),pb,'BENH_AN',m.ten_mau,m.mo_ta,bs)
    RETURNING ma_mau INTO dich;
    INSERT INTO public.phanmau(ma_mau,tieu_de,mo_ta,thu_tu)
    SELECT dich,tieu_de,mo_ta,thu_tu FROM public.phanmau WHERE ma_mau=p_nguon;
    INSERT INTO public.cauhoi(ma_mau,ma_phan,ma_code,noi_dung,loai_cau_hoi,bat_buoc,
        thu_tu,don_vi,gia_tri_nho_nhat,gia_tri_lon_nhat)
    SELECT dich,d.ma_phan,q.ma_code,q.noi_dung,q.loai_cau_hoi,q.bat_buoc,
        q.thu_tu,q.don_vi,q.gia_tri_nho_nhat,q.gia_tri_lon_nhat
    FROM public.cauhoi q JOIN public.phanmau s ON s.ma_phan=q.ma_phan
    JOIN public.phanmau d ON d.ma_mau=dich AND d.thu_tu=s.thu_tu WHERE q.ma_mau=p_nguon;
    -- Ánh xạ lại khóa cha theo mã ổn định, không mang ID cũ sang bản sao.
    UPDATE public.cauhoi d SET ma_cau_hoi_cha=cha.ma_cau_hoi,dieu_kien_hien_thi=q.dieu_kien_hien_thi
    FROM public.cauhoi q JOIN public.cauhoi g ON g.ma_cau_hoi=q.ma_cau_hoi_cha
    JOIN public.cauhoi cha ON cha.ma_mau=dich AND cha.ma_code=g.ma_code
    WHERE d.ma_mau=dich AND q.ma_mau=p_nguon AND d.ma_code=q.ma_code;
    INSERT INTO public.luachon(ma_cau_hoi,loai_cau_hoi,ma_code,noi_dung,thu_tu)
    SELECT d.ma_cau_hoi,l.loai_cau_hoi,l.ma_code,l.noi_dung,l.thu_tu
    FROM public.luachon l JOIN public.cauhoi q ON q.ma_cau_hoi=l.ma_cau_hoi
    JOIN public.cauhoi d ON d.ma_mau=dich AND d.ma_code=q.ma_code WHERE q.ma_mau=p_nguon;
    RETURN dich;
END $$;


--
-- Name: fn_tao_chi_dinh_can_lam_sang(bigint, bigint, text[], text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_tao_chi_dinh_can_lam_sang(p_ma_phien_kham bigint, p_ma_bac_si bigint, p_ds_ma text[], p_muc_do_uu_tien text DEFAULT 'THUONG'::text, p_ly_do text DEFAULT NULL::text, p_ghi_chu text DEFAULT NULL::text) RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_loai_benh_an  TEXT;
    v_trang_thai_hs TEXT;
    v_khong_hop_le  TEXT;
    v_ma_chi_dinh   BIGINT;
BEGIN
    IF p_ds_ma IS NULL OR cardinality(p_ds_ma) = 0 THEN
        RAISE EXCEPTION 'Phiếu chỉ định phải có ít nhất một mục';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.nhanvien WHERE ma_nhan_vien = p_ma_bac_si) THEN
        RAISE EXCEPTION 'Người chỉ định phải là nhân viên y tế';
    END IF;

    SELECT pk.loai_benh_an, h.trang_thai INTO v_loai_benh_an, v_trang_thai_hs
    FROM public.phienkham pk
    JOIN public.hosobenhan h ON h.ma_ho_so = pk.ma_ho_so
    WHERE pk.ma_phien_kham = p_ma_phien_kham;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không có phiên khám %', p_ma_phien_kham;
    END IF;
    IF v_trang_thai_hs = 'cancelled' THEN
        RAISE EXCEPTION 'Hồ sơ của phiên khám % đã hủy, không chỉ định được', p_ma_phien_kham;
    END IF;

    SELECT string_agg(DISTINCT x.ma, ', ') INTO v_khong_hop_le
    FROM unnest(p_ds_ma) AS x(ma)
    LEFT JOIN public.danhmuccanlamsang d ON d.ma_can_lam_sang = x.ma
    WHERE d.ma_can_lam_sang IS NULL
       OR NOT d.dang_su_dung
       OR d.pham_vi NOT IN ('CA_HAI', v_loai_benh_an);
    IF v_khong_hop_le IS NOT NULL THEN
        RAISE EXCEPTION 'Mục không có, đã ngừng dùng hoặc không dùng cho bệnh án %: %', v_loai_benh_an, v_khong_hop_le;
    END IF;

    INSERT INTO public.chidinhcanlamsang (ma_phien_kham, ma_bac_si, muc_do_uu_tien, ly_do_chi_dinh, ghi_chu)
    VALUES (p_ma_phien_kham, p_ma_bac_si, p_muc_do_uu_tien,
            nullif(btrim(p_ly_do), ''), nullif(btrim(p_ghi_chu), ''))
    RETURNING ma_chi_dinh INTO v_ma_chi_dinh;

    INSERT INTO public.chitietchidinhcanlamsang (ma_chi_dinh, ma_can_lam_sang)
    SELECT DISTINCT v_ma_chi_dinh, x.ma FROM unnest(p_ds_ma) AS x(ma);

    RETURN v_ma_chi_dinh;
END;
$$;


--
-- Name: fn_tao_ma_khoi_phuc(text, bytea, inet, interval, interval, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_tao_ma_khoi_phuc(p_ten_dang_nhap text, p_ma_hash bytea, p_ip inet DEFAULT NULL::inet, p_thoi_han interval DEFAULT '00:05:00'::interval, p_cho_gui_lai interval DEFAULT '00:01:00'::interval, p_toi_da_moi_gio integer DEFAULT 5, p_kenh text DEFAULT 'SMS'::text, OUT ket_qua text, OUT ma_khoi_phuc_moi bigint, OUT kenh text, OUT dia_chi_gui text) RETURNS record
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_ma_tai_khoan  BIGINT;
    v_dia_chi       TEXT;
    v_bay_gio       TIMESTAMPTZ;
    v_lan_cuoi      TIMESTAMPTZ;
    v_so_lan_gio    INTEGER;
BEGIN
    IF p_kenh IS DISTINCT FROM 'SMS' THEN
        RAISE EXCEPTION 'Kênh % chưa hỗ trợ (bảng nguoi chưa có email); hiện chỉ có SMS', p_kenh;
    END IF;

    -- Khóa dòng tài khoản: các yêu cầu đồng thời của cùng tài khoản phải xếp hàng.
    SELECT t.ma_tai_khoan, n.so_dien_thoai INTO v_ma_tai_khoan, v_dia_chi
    FROM public.taikhoan t
    JOIN public.nguoi n ON n.ma_nguoi = t.ma_nguoi
    WHERE lower(t.ten_dang_nhap) = lower(btrim(p_ten_dang_nhap))
      AND t.trang_thai_hoat_dong
    FOR NO KEY UPDATE OF t;
    IF NOT FOUND THEN
        ket_qua := 'KHONG_TIM_THAY';
        RETURN;
    END IF;

    v_bay_gio := clock_timestamp();
    SELECT max(m.thoi_diem_tao),
           count(*) FILTER (WHERE m.thoi_diem_tao > v_bay_gio - INTERVAL '1 hour')
    INTO v_lan_cuoi, v_so_lan_gio
    FROM public.makhoiphuc m
    WHERE m.ma_tai_khoan = v_ma_tai_khoan;

    IF v_lan_cuoi > v_bay_gio - p_cho_gui_lai THEN
        ket_qua := 'CHO_GUI_LAI';
        RETURN;
    END IF;
    IF v_so_lan_gio >= p_toi_da_moi_gio THEN
        ket_qua := 'QUA_GIOI_HAN';
        RETURN;
    END IF;

    UPDATE public.makhoiphuc
    SET thoi_diem_vo_hieu = v_bay_gio, ly_do_vo_hieu = 'CAP_MA_MOI'
    WHERE ma_tai_khoan = v_ma_tai_khoan
      AND thoi_diem_su_dung IS NULL AND thoi_diem_vo_hieu IS NULL;

    INSERT INTO public.makhoiphuc
        (ma_tai_khoan, ma_hash, kenh_gui, dia_chi_nhan, dia_chi_ip, thoi_diem_tao, thoi_diem_het_han)
    VALUES
        (v_ma_tai_khoan, p_ma_hash, p_kenh, v_dia_chi, p_ip, v_bay_gio, v_bay_gio + p_thoi_han)
    RETURNING ma_khoi_phuc INTO ma_khoi_phuc_moi;

    ket_qua := 'OK';
    kenh := p_kenh;
    dia_chi_gui := v_dia_chi;
END;
$$;


--
-- Name: fn_tao_phien_dang_nhap(bigint, bytea, text, text, inet); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_tao_phien_dang_nhap(p_ma_tai_khoan bigint, p_token_hash bytea, p_nen_tang text, p_ten_thiet_bi text DEFAULT NULL::text, p_ip inet DEFAULT NULL::inet) RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_thoi_han   INTERVAL;
    v_tuyet_doi  INTERVAL;
    v_ma_phien   BIGINT;
    v_bay_gio    TIMESTAMPTZ;
BEGIN
    IF p_nen_tang IS NULL THEN
        RAISE EXCEPTION 'Phải truyền nền tảng: ANDROID, IOS hoặc WEB';
    END IF;

    SELECT v.thoi_han_refresh_token, v.han_tuyet_doi_phien
    INTO v_thoi_han, v_tuyet_doi
    FROM public.taikhoan t
    JOIN public.vaitro v ON v.ma_vai_tro = t.ma_vai_tro
    WHERE t.ma_tai_khoan = p_ma_tai_khoan AND t.trang_thai_hoat_dong
    FOR SHARE OF t;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tài khoản % không tồn tại hoặc đã bị khóa', p_ma_tai_khoan;
    END IF;

    v_bay_gio := clock_timestamp();

    INSERT INTO public.phiendangnhap
        (ma_tai_khoan, nen_tang, ten_thiet_bi, dia_chi_ip_cuoi,
         thoi_diem_tao, thoi_diem_hoat_dong_cuoi, thoi_diem_het_han)
    VALUES
        (p_ma_tai_khoan, p_nen_tang, p_ten_thiet_bi, p_ip,
         v_bay_gio, v_bay_gio, v_bay_gio + v_tuyet_doi)
    RETURNING ma_phien_dang_nhap INTO v_ma_phien;

    INSERT INTO public.refreshtoken (ma_phien_dang_nhap, token_hash, thoi_diem_het_han)
    VALUES (v_ma_phien, p_token_hash, v_bay_gio + v_thoi_han);

    RETURN v_ma_phien;
END;
$$;


--
-- Name: fn_tao_phieu_phan_loai(bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_tao_phieu_phan_loai(p_ma_benh_nhan bigint DEFAULT NULL::bigint, p_ma_nguoi_tra_loi bigint DEFAULT NULL::bigint) RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_ma_mau   BIGINT;
    v_ma_phieu BIGINT;
BEGIN
    SELECT ma_mau INTO v_ma_mau
    FROM public.maubieu
    WHERE loai_mau = 'PHAN_LOAI' AND trang_thai = 'DANG_DUNG';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Chưa có bộ câu hỏi phân loại đang dùng';
    END IF;

    INSERT INTO public.phieutraloi (ma_mau, ma_benh_nhan, ma_nguoi_tra_loi)
    VALUES (v_ma_mau, p_ma_benh_nhan, p_ma_nguoi_tra_loi)
    RETURNING ma_phieu INTO v_ma_phieu;
    RETURN v_ma_phieu;
END;
$$;


--
-- Name: fn_thu_hoi_moi_phien(bigint, text, bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_thu_hoi_moi_phien(p_ma_tai_khoan bigint, p_ly_do text, p_ma_nguoi_thu_hoi bigint, p_giu_phien bigint DEFAULT NULL::bigint) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_so_phien INTEGER;
BEGIN
    IF p_ly_do IS NULL OR p_ly_do NOT IN ('DANG_XUAT', 'MAT_THIET_BI', 'QUAN_TRI') THEN
        RAISE EXCEPTION 'Lý do % không dùng cho thu hồi thủ công', p_ly_do;
    END IF;
    PERFORM public.fn_kiem_tra_quyen_thu_hoi(p_ma_tai_khoan, p_ma_nguoi_thu_hoi);

    UPDATE public.phiendangnhap
    SET thoi_diem_thu_hoi = clock_timestamp(),
        ly_do_thu_hoi     = p_ly_do,
        ma_nguoi_thu_hoi  = p_ma_nguoi_thu_hoi
    WHERE ma_tai_khoan = p_ma_tai_khoan
      AND thoi_diem_thu_hoi IS NULL
      AND ma_phien_dang_nhap IS DISTINCT FROM p_giu_phien;
    GET DIAGNOSTICS v_so_phien = ROW_COUNT;
    RETURN v_so_phien;
END;
$$;


--
-- Name: fn_thu_hoi_phien(bigint, bigint, text, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_thu_hoi_phien(p_ma_phien bigint, p_ma_tai_khoan bigint, p_ly_do text, p_ma_nguoi_thu_hoi bigint) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF p_ly_do IS NULL OR p_ly_do NOT IN ('DANG_XUAT', 'MAT_THIET_BI', 'QUAN_TRI') THEN
        RAISE EXCEPTION 'Lý do % không dùng cho thu hồi thủ công', p_ly_do;
    END IF;
    PERFORM public.fn_kiem_tra_quyen_thu_hoi(p_ma_tai_khoan, p_ma_nguoi_thu_hoi);

    UPDATE public.phiendangnhap
    SET thoi_diem_thu_hoi = clock_timestamp(),
        ly_do_thu_hoi     = p_ly_do,
        ma_nguoi_thu_hoi  = p_ma_nguoi_thu_hoi
    WHERE ma_phien_dang_nhap = p_ma_phien
      AND ma_tai_khoan = p_ma_tai_khoan
      AND thoi_diem_thu_hoi IS NULL;
    RETURN FOUND;
END;
$$;


--
-- Name: fn_thu_hoi_phien_theo_tai_khoan(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_thu_hoi_phien_theo_tai_khoan() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    v_ly_do TEXT;
BEGIN
    IF OLD.trang_thai_hoat_dong AND NOT NEW.trang_thai_hoat_dong THEN
        v_ly_do := 'KHOA_TAI_KHOAN';
    ELSIF NEW.mat_khau_ma_hoa IS DISTINCT FROM OLD.mat_khau_ma_hoa THEN
        v_ly_do := 'DOI_MAT_KHAU';
    ELSE
        RETURN NEW;
    END IF;

    UPDATE public.phiendangnhap
    SET thoi_diem_thu_hoi = clock_timestamp(), ly_do_thu_hoi = v_ly_do
    WHERE ma_tai_khoan = NEW.ma_tai_khoan AND thoi_diem_thu_hoi IS NULL;
    RETURN NEW;
END;
$$;


--
-- Name: fn_tinh_trang_thai_chi_dinh(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_tinh_trang_thai_chi_dinh(p_ma_chi_dinh bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_con_hieu_luc INTEGER;
    v_co_ket_qua   INTEGER;
    v_moi          TEXT;
BEGIN
    SELECT count(*) FILTER (WHERE trang_thai <> 'HUY'),
           count(*) FILTER (WHERE trang_thai = 'CO_KET_QUA')
    INTO v_con_hieu_luc, v_co_ket_qua
    FROM public.chitietchidinhcanlamsang
    WHERE ma_chi_dinh = p_ma_chi_dinh;
    IF v_con_hieu_luc = 0 THEN
        RETURN;
    END IF;
    v_moi := CASE
        WHEN v_co_ket_qua = 0 THEN 'CHO_KET_QUA'
        WHEN v_co_ket_qua < v_con_hieu_luc THEN 'MOT_PHAN'
        ELSE 'HOAN_THANH'
    END;
    UPDATE public.chidinhcanlamsang SET trang_thai = v_moi
    WHERE ma_chi_dinh = p_ma_chi_dinh AND trang_thai NOT IN ('HUY', v_moi);
END;
$$;


--
-- Name: fn_trg_cauhoi(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_cauhoi() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        PERFORM public.fn_kiem_tra_mau_con_nhap(OLD.ma_mau);
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF NEW.ma_mau IS NULL THEN
        SELECT ma_mau INTO NEW.ma_mau FROM public.phanmau WHERE ma_phan = NEW.ma_phan;
    END IF;
    PERFORM public.fn_kiem_tra_mau_con_nhap(NEW.ma_mau);
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_cautraloi(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_cautraloi() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_cau_hoi public.cauhoi%ROWTYPE;
BEGIN
    IF TG_OP <> 'INSERT' AND EXISTS (
        SELECT 1 FROM public.phieutraloi WHERE ma_phieu = OLD.ma_phieu AND trang_thai = 'DA_NOP'
    ) THEN
        RAISE EXCEPTION 'Phiếu % đã nộp, không sửa câu trả lời được', OLD.ma_phieu;
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.phieutraloi WHERE ma_phieu = NEW.ma_phieu AND trang_thai = 'DA_NOP'
    ) THEN
        RAISE EXCEPTION 'Phiếu % đã nộp, không sửa câu trả lời được', NEW.ma_phieu;
    END IF;

    SELECT * INTO v_cau_hoi FROM public.cauhoi WHERE ma_cau_hoi = NEW.ma_cau_hoi;
    IF FOUND THEN
        NEW.ma_mau := coalesce(NEW.ma_mau, v_cau_hoi.ma_mau);
        NEW.loai_cau_hoi := coalesce(NEW.loai_cau_hoi, v_cau_hoi.loai_cau_hoi);
        IF NEW.gia_tri_so < v_cau_hoi.gia_tri_nho_nhat OR NEW.gia_tri_so > v_cau_hoi.gia_tri_lon_nhat THEN
            RAISE EXCEPTION 'Câu %: giá trị % ngoài khoảng [%, %]', v_cau_hoi.ma_code,
                NEW.gia_tri_so, v_cau_hoi.gia_tri_nho_nhat, v_cau_hoi.gia_tri_lon_nhat;
        END IF;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.thoi_diem_cap_nhat := clock_timestamp();
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_cautraloiluachon(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_cautraloiluachon() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_ma_cau_tra_loi BIGINT;
BEGIN
    v_ma_cau_tra_loi := CASE WHEN TG_OP = 'DELETE' THEN OLD.ma_cau_tra_loi ELSE NEW.ma_cau_tra_loi END;
    IF EXISTS (
        SELECT 1
        FROM public.cautraloi c
        JOIN public.phieutraloi p ON p.ma_phieu = c.ma_phieu
        WHERE c.ma_cau_tra_loi = v_ma_cau_tra_loi AND p.trang_thai = 'DA_NOP'
    ) THEN
        RAISE EXCEPTION 'Phiếu đã nộp, không sửa câu trả lời được';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF NEW.ma_cau_hoi IS NULL THEN
        SELECT ma_cau_hoi INTO NEW.ma_cau_hoi FROM public.cautraloi WHERE ma_cau_tra_loi = NEW.ma_cau_tra_loi;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_chidinhcanlamsang(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_chidinhcanlamsang() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF OLD.trang_thai = 'HUY' AND NEW.trang_thai <> 'HUY' THEN
        RAISE EXCEPTION 'Phiếu chỉ định % đã hủy, không đổi trạng thái được', OLD.ma_chi_dinh;
    END IF;
    IF ROW(NEW.ma_phien_kham, NEW.thoi_diem_chi_dinh) IS DISTINCT FROM ROW(OLD.ma_phien_kham, OLD.thoi_diem_chi_dinh) THEN
        RAISE EXCEPTION 'Không đổi phiên khám hoặc thời điểm chỉ định của phiếu %', OLD.ma_chi_dinh;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_chitietchidinhcanlamsang(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_chitietchidinhcanlamsang() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_trang_thai_phieu  TEXT;
    v_ma_phien_kham     BIGINT;
    v_loai_benh_an      TEXT;
    v_ho_so_chi_dinh    BIGINT;
    v_ho_so_ket_qua     BIGINT;
    v_pham_vi           TEXT;
    v_dang_su_dung      BOOLEAN;
BEGIN
    SELECT c.trang_thai, c.ma_phien_kham, pk.loai_benh_an, pk.ma_ho_so
    INTO v_trang_thai_phieu, v_ma_phien_kham, v_loai_benh_an, v_ho_so_chi_dinh
    FROM public.chidinhcanlamsang c
    JOIN public.phienkham pk ON pk.ma_phien_kham = c.ma_phien_kham
    WHERE c.ma_chi_dinh = NEW.ma_chi_dinh;

    IF v_trang_thai_phieu = 'HUY' AND NEW.trang_thai <> 'HUY' THEN
        RAISE EXCEPTION 'Phiếu chỉ định % đã hủy', NEW.ma_chi_dinh;
    END IF;

    IF TG_OP = 'INSERT' THEN
        SELECT pham_vi, dang_su_dung INTO v_pham_vi, v_dang_su_dung
        FROM public.danhmuccanlamsang WHERE ma_can_lam_sang = NEW.ma_can_lam_sang;
        IF v_dang_su_dung IS FALSE THEN
            RAISE EXCEPTION 'Mục % đã ngừng sử dụng', NEW.ma_can_lam_sang;
        END IF;
        IF v_pham_vi IS NOT NULL AND v_pham_vi NOT IN ('CA_HAI', v_loai_benh_an) THEN
            RAISE EXCEPTION 'Mục % chỉ dùng cho bệnh án %, phiên khám là %',
                NEW.ma_can_lam_sang, v_pham_vi, v_loai_benh_an;
        END IF;
    ELSE
        IF ROW(NEW.ma_chi_dinh, NEW.ma_can_lam_sang) IS DISTINCT FROM ROW(OLD.ma_chi_dinh, OLD.ma_can_lam_sang) THEN
            RAISE EXCEPTION 'Không đổi phiếu hoặc mã mục của chi tiết %', OLD.ma_chi_tiet;
        END IF;
        IF OLD.trang_thai = 'HUY' AND NEW.trang_thai <> 'HUY' THEN
            RAISE EXCEPTION 'Mục % đã hủy', OLD.ma_can_lam_sang;
        END IF;
        IF OLD.trang_thai = 'CO_KET_QUA' AND NEW.trang_thai <> 'CO_KET_QUA' THEN
            RAISE EXCEPTION 'Mục % đã có kết quả, không đưa về chờ hoặc hủy được', OLD.ma_can_lam_sang;
        END IF;
    END IF;

    IF NEW.ma_ket_qua_can_lam_sang IS NOT NULL THEN
        SELECT pk.ma_ho_so INTO v_ho_so_ket_qua
        FROM public.ketquacanlamsang k
        JOIN public.phienkham pk ON pk.ma_phien_kham = k.ma_phien_kham
        WHERE k.ma_ket_qua_can_lam_sang = NEW.ma_ket_qua_can_lam_sang;
        IF v_ho_so_ket_qua IS DISTINCT FROM v_ho_so_chi_dinh THEN
            RAISE EXCEPTION 'Phiếu kết quả % không thuộc hồ sơ của chỉ định %',
                NEW.ma_ket_qua_can_lam_sang, NEW.ma_chi_dinh;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_chitietchidinhcanlamsang_trang_thai(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_chitietchidinhcanlamsang_trang_thai() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        PERFORM public.fn_tinh_trang_thai_chi_dinh(OLD.ma_chi_dinh);
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.ma_chi_dinh <> OLD.ma_chi_dinh) THEN
        PERFORM public.fn_tinh_trang_thai_chi_dinh(NEW.ma_chi_dinh);
    END IF;
    RETURN NULL;
END;
$$;


--
-- Name: fn_trg_chon_mau_benh_an(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_chon_mau_benh_an() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    m public.maubieu%ROWTYPE;
    id_mau bigint;
    bs bigint;
    ban_dau bigint;
BEGIN
    IF TG_OP='UPDATE' AND (OLD.loai_benh_an='TUY_CHINH' OR NEW.loai_benh_an='TUY_CHINH') THEN
        IF OLD.loai_benh_an<>NEW.loai_benh_an THEN
            RAISE EXCEPTION 'Không đổi loại hồ sơ hoặc phiên tùy chỉnh';
        END IF;
        IF TG_TABLE_NAME='hosobenhan' THEN
            IF OLD.ma_mau_ban_dau IS DISTINCT FROM NEW.ma_mau_ban_dau THEN
                RAISE EXCEPTION 'Không đổi mẫu ban đầu';
            END IF;
        ELSIF ROW(OLD.ma_mau,OLD.ma_ho_so,OLD.lan_kham_thu,OLD.ma_bac_si)
              IS DISTINCT FROM ROW(NEW.ma_mau,NEW.ma_ho_so,NEW.lan_kham_thu,NEW.ma_bac_si) THEN
            RAISE EXCEPTION 'Không chuyển phiên tùy chỉnh đã tạo';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.loai_benh_an<>'TUY_CHINH' THEN RETURN NEW; END IF;
    IF TG_TABLE_NAME='hosobenhan' THEN
        id_mau := NEW.ma_mau_ban_dau;
        bs := public.fn_bac_si_hien_tai();
    ELSE
        id_mau := NEW.ma_mau;
        bs := public.fn_bac_si_hien_tai();
        IF bs IS DISTINCT FROM NEW.ma_bac_si THEN
            RAISE EXCEPTION 'Cần đúng bác sĩ khám' USING ERRCODE='42501';
        END IF;
        SELECT ma_mau_ban_dau INTO ban_dau FROM public.hosobenhan
            WHERE ma_ho_so=NEW.ma_ho_so FOR UPDATE;
        IF NEW.lan_kham_thu=1 AND id_mau IS DISTINCT FROM ban_dau THEN
            RAISE EXCEPTION 'Phiên đầu phải dùng mẫu ban đầu';
        ELSIF NEW.lan_kham_thu>1 AND NOT EXISTS
            (SELECT FROM public.phienkham WHERE ma_ho_so=NEW.ma_ho_so AND lan_kham_thu=1) THEN
            RAISE EXCEPTION 'Chưa có phiên đầu';
        END IF;
        IF NEW.lan_kham_thu>1 THEN ban_dau := NULL; END IF;
    END IF;
    SELECT * INTO m FROM public.maubieu WHERE ma_mau=id_mau AND loai_mau='BENH_AN' FOR SHARE;
    -- Cho nhận ca đã đặt mẫu trước khi tác giả phát hành phiên bản thay thế.
    IF NOT FOUND OR (m.trang_thai<>'DANG_DUNG' AND id_mau IS DISTINCT FROM ban_dau) OR
        (m.pham_vi_chia_se='RIENG_TU' AND bs IS DISTINCT FROM m.ma_nguoi_tao) THEN
        RAISE EXCEPTION 'Mẫu bệnh án không khả dụng' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
END $$;


--
-- Name: fn_trg_chu_mau_benh_an(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_chu_mau_benh_an() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    bs bigint;
BEGIN
    IF TG_OP='UPDATE' AND (OLD.loai_mau='BENH_AN' OR NEW.loai_mau='BENH_AN')
       AND ROW(OLD.loai_mau,OLD.ma_nguoi_tao,OLD.ma_code,OLD.phien_ban,OLD.ma_mau)
       IS DISTINCT FROM ROW(NEW.loai_mau,NEW.ma_nguoi_tao,NEW.ma_code,NEW.phien_ban,NEW.ma_mau) THEN
        RAISE EXCEPTION 'Không đổi loại, chủ, mã hoặc phiên bản mẫu bệnh án';
    END IF;
    IF TG_OP='DELETE' THEN
        IF OLD.loai_mau='BENH_AN' AND OLD.ma_nguoi_tao IS DISTINCT FROM public.fn_bac_si_hien_tai() THEN
            RAISE EXCEPTION 'Chỉ tác giả được xóa mẫu' USING ERRCODE='42501';
        END IF;
        RETURN OLD;
    END IF;
    -- fn_phat_hanh_mau của 14_12 thay phiên bản theo ma_code toàn cục.
    IF TG_OP='INSERT' OR NEW.ma_code IS DISTINCT FROM OLD.ma_code OR NEW.loai_mau IS DISTINCT FROM OLD.loai_mau THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(NEW.ma_code, 1512));
        IF EXISTS (SELECT FROM public.maubieu m WHERE m.ma_code=NEW.ma_code
            AND (m.loai_mau='BENH_AN' OR NEW.loai_mau='BENH_AN')
            AND (m.loai_mau<>NEW.loai_mau OR m.ma_nguoi_tao IS DISTINCT FROM NEW.ma_nguoi_tao)) THEN
            RAISE EXCEPTION 'Mã mẫu đã thuộc loại hoặc tác giả khác';
        END IF;
    END IF;
    IF NEW.loai_mau='BENH_AN' THEN
        bs := public.fn_bac_si_hien_tai();
        IF bs IS NULL OR bs IS DISTINCT FROM NEW.ma_nguoi_tao THEN
            RAISE EXCEPTION 'Cần bác sĩ là tác giả mẫu' USING ERRCODE='42501';
        END IF;
        IF TG_OP='INSERT' AND NEW.trang_thai<>'NHAP' THEN
            RAISE EXCEPTION 'Phải tạo nháp trước khi phát hành';
        END IF;
        NEW.pham_vi_chia_se := coalesce(NEW.pham_vi_chia_se,'RIENG_TU');
    END IF;
    RETURN NEW;
END $$;


--
-- Name: fn_trg_giu_phien_tra_loi(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_giu_phien_tra_loi() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF OLD.loai_mau='BENH_AN' AND NOT EXISTS (
        SELECT FROM public.phienkham WHERE ma_phien_kham=OLD.ma_phien_kham
          AND ma_bac_si=public.fn_bac_si_hien_tai()
    ) THEN
        RAISE EXCEPTION 'Chỉ bác sĩ khám được sửa phiếu bệnh án' USING ERRCODE='42501';
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    IF NEW.ma_phien_kham IS DISTINCT FROM OLD.ma_phien_kham THEN
        RAISE EXCEPTION 'Không chuyển phiếu sang phiên khác';
    END IF;
    RETURN NEW;
END $$;


--
-- Name: fn_trg_luachon(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_luachon() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_ma_mau BIGINT;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        SELECT ma_mau INTO v_ma_mau FROM public.cauhoi WHERE ma_cau_hoi = OLD.ma_cau_hoi;
        PERFORM public.fn_kiem_tra_mau_con_nhap(v_ma_mau);
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    SELECT ma_mau, coalesce(NEW.loai_cau_hoi, loai_cau_hoi)
    INTO v_ma_mau, NEW.loai_cau_hoi
    FROM public.cauhoi WHERE ma_cau_hoi = NEW.ma_cau_hoi;
    PERFORM public.fn_kiem_tra_mau_con_nhap(v_ma_mau);
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_maubieu(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_maubieu() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.trang_thai <> 'NHAP' THEN
            RAISE EXCEPTION 'Mẫu % đã phát hành, không xóa được; hãy chuyển sang NGUNG_DUNG', OLD.ma_mau;
        END IF;
        RETURN OLD;
    END IF;

    IF OLD.trang_thai = 'NHAP' THEN
        IF NEW.trang_thai = 'NGUNG_DUNG' THEN
            RAISE EXCEPTION 'Mẫu NHAP phải phát hành (DANG_DUNG) trước khi ngừng dùng';
        END IF;
        IF NEW.trang_thai = 'DANG_DUNG' THEN
            IF NOT EXISTS (SELECT 1 FROM public.cauhoi WHERE ma_mau = NEW.ma_mau) THEN
                RAISE EXCEPTION 'Mẫu % chưa có câu hỏi, không phát hành được', NEW.ma_mau;
            END IF;
            NEW.thoi_diem_phat_hanh := clock_timestamp();
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.trang_thai = 'NHAP' THEN
        RAISE EXCEPTION 'Không đưa mẫu đã phát hành về NHAP; hãy tạo phiên bản mới';
    END IF;
    IF ROW(NEW.ma_code, NEW.phien_ban, NEW.loai_mau, NEW.ten_mau, NEW.mo_ta,
           NEW.ma_nguoi_tao, NEW.thoi_diem_phat_hanh)
       IS DISTINCT FROM
       ROW(OLD.ma_code, OLD.phien_ban, OLD.loai_mau, OLD.ten_mau, OLD.mo_ta,
           OLD.ma_nguoi_tao, OLD.thoi_diem_phat_hanh) THEN
        RAISE EXCEPTION 'Mẫu % đã phát hành, chỉ được đổi trạng thái', OLD.ma_mau;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_phanmau(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_phanmau() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        PERFORM public.fn_kiem_tra_mau_con_nhap(OLD.ma_mau);
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    PERFORM public.fn_kiem_tra_mau_con_nhap(NEW.ma_mau);
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_phieuphanloai(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_phieuphanloai() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Không xóa kết quả phân loại của phiếu %', OLD.ma_phieu;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.phieutraloi WHERE ma_phieu = NEW.ma_phieu AND trang_thai = 'DA_NOP'
        ) THEN
            RAISE EXCEPTION 'Chỉ ghi kết quả phân loại cho phiếu đã nộp';
        END IF;
        IF NEW.ma_nguoi_xac_nhan IS NOT NULL THEN
            RAISE EXCEPTION 'Bác sĩ chốt sau, bằng fn_xac_nhan_phan_loai';
        END IF;
        RETURN NEW;
    END IF;

    IF ROW(NEW.ket_qua_goi_y, NEW.phien_ban_quy_tac, NEW.thoi_diem_tao)
       IS DISTINCT FROM ROW(OLD.ket_qua_goi_y, OLD.phien_ban_quy_tac, OLD.thoi_diem_tao) THEN
        RAISE EXCEPTION 'Phiếu % đã nộp, không sửa kết quả gợi ý', OLD.ma_phieu;
    END IF;
    IF OLD.ma_nguoi_xac_nhan IS NOT NULL
       AND ROW(NEW.ma_nguoi_xac_nhan, NEW.thoi_diem_xac_nhan)
           IS DISTINCT FROM ROW(OLD.ma_nguoi_xac_nhan, OLD.thoi_diem_xac_nhan) THEN
        RAISE EXCEPTION 'Phiếu % đã được bác sĩ chốt', OLD.ma_phieu;
    END IF;
    IF NEW.ma_nguoi_xac_nhan IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.phieutraloi WHERE ma_phieu = NEW.ma_phieu AND ma_ho_so IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Phải gắn phiếu % vào hồ sơ trước khi chốt', NEW.ma_phieu;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_phieutraloi(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_phieutraloi() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_trang_thai_mau TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT trang_thai, loai_mau INTO v_trang_thai_mau, NEW.loai_mau
        FROM public.maubieu WHERE ma_mau = NEW.ma_mau;
        IF NEW.loai_mau='BENH_AN' THEN
            IF NOT EXISTS (SELECT FROM public.phienkham pk
                WHERE pk.ma_phien_kham=NEW.ma_phien_kham
                  AND pk.ma_bac_si=public.fn_bac_si_hien_tai()) THEN
                RAISE EXCEPTION 'Chỉ bác sĩ khám được tạo phiếu bệnh án' USING ERRCODE='42501';
            END IF;
        ELSIF v_trang_thai_mau IS DISTINCT FROM 'DANG_DUNG' THEN
            RAISE EXCEPTION 'Chỉ tạo phiếu cho mẫu đang dùng (DANG_DUNG)';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        IF OLD.trang_thai = 'DA_NOP' THEN
            RAISE EXCEPTION 'Phiếu % đã nộp, không xóa được', OLD.ma_phieu;
        END IF;
        RETURN OLD;
    END IF;

    IF ROW(NEW.ma_mau, NEW.loai_mau, NEW.thoi_diem_tao)
       IS DISTINCT FROM ROW(OLD.ma_mau, OLD.loai_mau, OLD.thoi_diem_tao) THEN
        RAISE EXCEPTION 'Không đổi mẫu hoặc thời điểm tạo của phiếu';
    END IF;
    IF OLD.ma_benh_nhan IS NOT NULL AND NEW.ma_benh_nhan IS DISTINCT FROM OLD.ma_benh_nhan THEN
        RAISE EXCEPTION 'Phiếu % đã gắn bệnh nhân, không đổi được', OLD.ma_phieu;
    END IF;
    IF OLD.ma_ho_so IS NOT NULL AND NEW.ma_ho_so IS DISTINCT FROM OLD.ma_ho_so THEN
        RAISE EXCEPTION 'Phiếu % đã gắn hồ sơ, không đổi được', OLD.ma_phieu;
    END IF;
    IF OLD.trang_thai = 'DA_NOP'
       AND ROW(NEW.trang_thai, NEW.thoi_diem_nop) IS DISTINCT FROM ROW(OLD.trang_thai, OLD.thoi_diem_nop) THEN
        RAISE EXCEPTION 'Phiếu % đã nộp, không đổi trạng thái được', OLD.ma_phieu;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_trg_quyen_ghi_cau_tra_loi(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_trg_quyen_ghi_cau_tra_loi() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE ids bigint[];
BEGIN
    IF TG_TABLE_NAME='cautraloi' THEN
        ids := ARRAY[OLD.ma_phieu,NEW.ma_phieu];
    ELSE
        SELECT array_agg(ma_phieu) INTO ids FROM public.cautraloi
        WHERE ma_cau_tra_loi IN (OLD.ma_cau_tra_loi,NEW.ma_cau_tra_loi);
    END IF;
    IF EXISTS (
        SELECT FROM public.phieutraloi t JOIN public.phienkham k USING (ma_phien_kham)
        WHERE t.ma_phieu=ANY(ids) AND t.loai_mau='BENH_AN'
          AND k.ma_bac_si IS DISTINCT FROM public.fn_bac_si_hien_tai()
    ) THEN
        RAISE EXCEPTION 'Không được sửa câu trả lời của ca khác' USING ERRCODE='42501';
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;


--
-- Name: fn_vo_hieu_thiet_bi_theo_phien(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_vo_hieu_thiet_bi_theo_phien() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF OLD.thoi_diem_thu_hoi IS NULL AND NEW.thoi_diem_thu_hoi IS NOT NULL THEN
        UPDATE public.thietbinhanthongbao
        SET thoi_diem_vo_hieu = clock_timestamp(), ly_do_vo_hieu = 'THU_HOI_PHIEN'
        WHERE ma_phien_dang_nhap = NEW.ma_phien_dang_nhap AND thoi_diem_vo_hieu IS NULL;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_vo_hieu_thiet_bi_theo_tai_khoan(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_vo_hieu_thiet_bi_theo_tai_khoan() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF OLD.trang_thai_hoat_dong AND NOT NEW.trang_thai_hoat_dong THEN
        UPDATE public.thietbinhanthongbao
        SET thoi_diem_vo_hieu = clock_timestamp(), ly_do_vo_hieu = 'KHOA_TAI_KHOAN'
        WHERE ma_tai_khoan = NEW.ma_tai_khoan AND thoi_diem_vo_hieu IS NULL;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_xac_minh_ma_khoi_phuc(text, bytea, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_xac_minh_ma_khoi_phuc(p_ten_dang_nhap text, p_ma_hash bytea, p_danh_dau_da_dung boolean, OUT ket_qua text, OUT ma_tai_khoan_kq bigint) RETURNS record
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_ma       public.makhoiphuc%ROWTYPE;
    v_bay_gio  TIMESTAMPTZ;
BEGIN
    -- Thứ tự khóa: taikhoan -> makhoiphuc (giống fn_tao_ma_khoi_phuc).
    SELECT t.ma_tai_khoan INTO ma_tai_khoan_kq
    FROM public.taikhoan t
    WHERE lower(t.ten_dang_nhap) = lower(btrim(p_ten_dang_nhap))
      AND t.trang_thai_hoat_dong
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        ket_qua := 'KHONG_HOP_LE';
        RETURN;
    END IF;

    SELECT * INTO v_ma
    FROM public.makhoiphuc
    WHERE ma_tai_khoan = ma_tai_khoan_kq
      AND thoi_diem_su_dung IS NULL AND thoi_diem_vo_hieu IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
        ket_qua := 'KHONG_HOP_LE';
        ma_tai_khoan_kq := NULL;
        RETURN;
    END IF;

    v_bay_gio := clock_timestamp();
    IF v_ma.thoi_diem_het_han <= v_bay_gio THEN
        ket_qua := 'HET_HAN';
        ma_tai_khoan_kq := NULL;
        RETURN;
    END IF;

    IF p_ma_hash IS DISTINCT FROM v_ma.ma_hash THEN
        UPDATE public.makhoiphuc
        SET so_lan_nhap_sai = so_lan_nhap_sai + 1,
            thoi_diem_vo_hieu = CASE WHEN so_lan_nhap_sai + 1 >= 5 THEN v_bay_gio END,
            ly_do_vo_hieu     = CASE WHEN so_lan_nhap_sai + 1 >= 5 THEN 'NHAP_SAI_QUA_SO_LAN' END
        WHERE ma_khoi_phuc = v_ma.ma_khoi_phuc;
        ket_qua := CASE WHEN v_ma.so_lan_nhap_sai + 1 >= 5 THEN 'HET_LUOT' ELSE 'SAI_MA' END;
        ma_tai_khoan_kq := NULL;
        RETURN;
    END IF;

    IF p_danh_dau_da_dung THEN
        UPDATE public.makhoiphuc SET thoi_diem_su_dung = v_bay_gio
        WHERE ma_khoi_phuc = v_ma.ma_khoi_phuc;
    END IF;
    ket_qua := 'OK';
END;
$$;


--
-- Name: fn_xac_nhan_phan_loai(bigint, bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_xac_nhan_phan_loai(p_ma_phieu bigint, p_ma_ho_so bigint, p_ma_nhan_vien bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_phieu        public.phieutraloi%ROWTYPE;
    v_ma_benh_nhan BIGINT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.nhanvien WHERE ma_nhan_vien = p_ma_nhan_vien) THEN
        RAISE EXCEPTION 'Chỉ nhân viên y tế được chốt phân loại';
    END IF;
    SELECT ma_benh_nhan INTO v_ma_benh_nhan FROM public.hosobenhan WHERE ma_ho_so = p_ma_ho_so;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không có hồ sơ %', p_ma_ho_so;
    END IF;

    SELECT * INTO v_phieu FROM public.phieutraloi WHERE ma_phieu = p_ma_phieu FOR UPDATE;
    IF NOT FOUND OR v_phieu.loai_mau <> 'PHAN_LOAI' OR v_phieu.trang_thai <> 'DA_NOP' THEN
        RAISE EXCEPTION 'Phiếu % không tồn tại, không phải phiếu phân loại hoặc chưa nộp', p_ma_phieu;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.phieuphanloai WHERE ma_phieu = p_ma_phieu AND ma_nguoi_xac_nhan IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Phiếu % đã được bác sĩ chốt', p_ma_phieu;
    END IF;

    -- Phiếu của bệnh nhân khác sẽ bị FK (ma_ho_so, ma_benh_nhan) chặn;
    -- phiếu đã gắn hồ sơ khác sẽ bị trigger chặn.
    UPDATE public.phieutraloi
    SET ma_ho_so = p_ma_ho_so,
        ma_benh_nhan = coalesce(ma_benh_nhan, v_ma_benh_nhan)
    WHERE ma_phieu = p_ma_phieu;
    UPDATE public.phieuphanloai
    SET ma_nguoi_xac_nhan = p_ma_nhan_vien, thoi_diem_xac_nhan = clock_timestamp()
    WHERE ma_phieu = p_ma_phieu;
END;
$$;


--
-- Name: fn_xoa_thong_bao(bigint, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_xoa_thong_bao(p_ma_thong_bao bigint, p_ma_tai_khoan bigint) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE public.thongbao
    SET thoi_diem_xoa = clock_timestamp()
    WHERE ma_thong_bao = p_ma_thong_bao
      AND ma_tai_khoan = p_ma_tai_khoan
      AND thoi_diem_xoa IS NULL;
    RETURN FOUND;
END;
$$;


--
-- Name: anhchuptonthuong; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.anhchuptonthuong (
    ma_anh bigint NOT NULL,
    ma_tep_dinh_kem bigint NOT NULL,
    ma_dot_ton_thuong_da bigint,
    ma_vi_tri_ton_thuong bigint,
    thoi_diem_chup timestamp with time zone NOT NULL,
    moc_tien_trien character varying(50),
    diem_ngua_nrs smallint,
    diem_dau_nrs smallint,
    diem_bong_rat_nrs smallint,
    so_luong_not_san integer,
    chi_so_auas_cuc_bo numeric(5,2),
    url_anh character varying(500),
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_anh_bong_rat_nrs CHECK (((diem_bong_rat_nrs >= 0) AND (diem_bong_rat_nrs <= 10))),
    CONSTRAINT ck_anh_dau_nrs CHECK (((diem_dau_nrs >= 0) AND (diem_dau_nrs <= 10))),
    CONSTRAINT ck_anh_ngua_nrs CHECK (((diem_ngua_nrs >= 0) AND (diem_ngua_nrs <= 10))),
    CONSTRAINT ck_anh_so_luong CHECK ((so_luong_not_san >= 0)),
    CONSTRAINT ck_anh_vitri_can_dot CHECK (((ma_vi_tri_ton_thuong IS NULL) OR (ma_dot_ton_thuong_da IS NOT NULL)))
);


--
-- Name: anhchuptonthuong_ma_anh_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.anhchuptonthuong ALTER COLUMN ma_anh ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.anhchuptonthuong_ma_anh_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: benhanmaydaycap; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.benhanmaydaycap (
    ma_ho_so bigint NOT NULL,
    loai_benh_an text GENERATED ALWAYS AS ('CAP'::text) STORED,
    nhap_vien boolean,
    cd_soc_phan_ve boolean,
    cd_phan_ve boolean,
    cd_may_day_cap_nang boolean,
    cd_may_day_cap_thong_thuong boolean,
    tien_su_benh_nen_da text,
    tien_su_benh_nen_ho_hap text,
    tien_su_benh_nen_tuan_hoan text,
    tien_su_benh_tim_mach_ghi_ro text,
    tien_su_benh_tieu_hoa_man_tinh_ghi_ro text,
    tien_su_benh_nen_tieu_hoa text,
    nhom_yeu_to_nghi_ngo text,
    co_nghi_ngo_dot_nay boolean,
    ten_yeu_to_nghi_ngo text,
    loai_tien_su text,
    da_tung_phan_ung_truoc_day boolean,
    thoi_gian_tiep_xuc_den_khoi_phat interval,
    thoi_gian_keo_dai_tb interval,
    dot_gan_nhat_cach interval,
    tien_su_phan_ve_ghi_ro text,
    tien_su_di_ung_ghi_ro text,
    da_dieu_tri_benh_dot_nay boolean,
    tuoi_lan_dau_bi_benh integer,
    so_lan_may_day_cap_truoc integer,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    benh_phu text,
    CONSTRAINT ck_benhanmaydaycap_dot_gan_nhat CHECK ((dot_gan_nhat_cach >= '00:00:00'::interval)),
    CONSTRAINT ck_benhanmaydaycap_keo_dai CHECK ((thoi_gian_keo_dai_tb >= '00:00:00'::interval)),
    CONSTRAINT ck_benhanmaydaycap_so_lan CHECK ((so_lan_may_day_cap_truoc >= 0)),
    CONSTRAINT ck_benhanmaydaycap_tiep_xuc CHECK ((thoi_gian_tiep_xuc_den_khoi_phat >= '00:00:00'::interval)),
    CONSTRAINT ck_benhanmaydaycap_tuoi CHECK ((tuoi_lan_dau_bi_benh >= 0))
);


--
-- Name: benhanmaydayman; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.benhanmaydayman (
    ma_ho_so bigint NOT NULL,
    loai_benh_an text GENERATED ALWAYS AS ('MAN'::text) STORED,
    chan_doan_chinh text,
    phan_nhom_csu text,
    chung_da_ve_noi boolean,
    may_day_cholinergic boolean,
    may_day_do_lanh boolean,
    may_day_adrenergic boolean,
    may_day_do_nuoc boolean,
    may_day_do_anh_sang boolean,
    may_day_cam_ung_khac boolean,
    may_day_cam_ung_khac_ghi_ro text,
    bieu_hien_qua_trinh_benh text,
    CONSTRAINT ck_benhanmaydayman_bieu_hien CHECK ((bieu_hien_qua_trinh_benh = ANY (ARRAY['Chi san phu'::text, 'Chi phu mach'::text, 'San phu + phu mach'::text]))),
    CONSTRAINT ck_benhanmaydayman_chan_doan CHECK ((chan_doan_chinh = ANY (ARRAY['CSU'::text, 'CIndU'::text, 'CSU + CIndU'::text, 'Phu mach don thuan'::text]))),
    CONSTRAINT ck_benhanmaydayman_csu CHECK ((phan_nhom_csu = ANY (ARRAY['CSU Type I'::text, 'CSU Type IIb'::text, 'Chong lap Type I + Type IIb'::text, 'Khong xac dinh'::text]))),
    CONSTRAINT ck_detail_may_day_cam_ung_khac CHECK ((((may_day_cam_ung_khac IS TRUE) AND (may_day_cam_ung_khac_ghi_ro IS NOT NULL) AND (btrim(may_day_cam_ung_khac_ghi_ro) <> ''::text)) OR ((NOT (may_day_cam_ung_khac IS TRUE)) AND (may_day_cam_ung_khac_ghi_ro IS NULL))))
);


--
-- Name: benhnhan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.benhnhan (
    ma_benh_nhan bigint NOT NULL,
    ma_his character varying(50),
    nghe_nghiep character varying(40),
    dan_toc character varying(50),
    bhyt_so_the character varying(30),
    bhyt_gia_tri_den date,
    nguoi_nha_ho_ten_dia_chi text,
    nguoi_nha_so_dien_thoai character varying(10),
    CONSTRAINT ck_benh_nhan_bhyt CHECK ((btrim((bhyt_so_the)::text) <> ''::text)),
    CONSTRAINT ck_benh_nhan_ma_his CHECK ((btrim((ma_his)::text) <> ''::text)),
    CONSTRAINT ck_benh_nhan_nghe_nghiep CHECK (((nghe_nghiep)::text = ANY ((ARRAY['Cong nhan'::character varying, 'Nong dan'::character varying, 'Hoc sinh - Sinh vien'::character varying, 'Can bo cong chuc'::character varying, 'Khac'::character varying])::text[]))),
    CONSTRAINT ck_benh_nhan_sdt_nguoi_nha CHECK (((nguoi_nha_so_dien_thoai)::text ~ '^[0-9]{10}$'::text))
);


--
-- Name: benhsucacdotbenhtruoc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.benhsucacdotbenhtruoc (
    ma_tien_su bigint NOT NULL,
    ma_ho_so bigint NOT NULL,
    tung_co_dot_tuong_tu boolean,
    tuoi_khoi_phat smallint,
    so_dot_truoc integer,
    kieu_dien_bien character varying,
    bieu_hien_dot_truoc text,
    da_tung_nhap_vien boolean,
    so_lan_nhap_vien integer,
    thoi_gian_tu_dot_gan_nhat numeric,
    dien_bien_cac_dot_truoc text,
    CONSTRAINT ck_benh_su_so_dot CHECK ((so_dot_truoc >= 0)),
    CONSTRAINT ck_benh_su_so_lan_nhap_vien CHECK ((so_lan_nhap_vien >= 0)),
    CONSTRAINT ck_benh_su_thoi_gian CHECK (((thoi_gian_tu_dot_gan_nhat >= (0)::numeric) AND (thoi_gian_tu_dot_gan_nhat < 'Infinity'::numeric))),
    CONSTRAINT ck_benh_su_tuoi CHECK ((tuoi_khoi_phat >= 0))
);


--
-- Name: benhsucacdotbenhtruoc_ma_tien_su_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.benhsucacdotbenhtruoc ALTER COLUMN ma_tien_su ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.benhsucacdotbenhtruoc_ma_tien_su_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cauhoi; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cauhoi (
    ma_cau_hoi bigint NOT NULL,
    ma_mau bigint NOT NULL,
    ma_phan bigint NOT NULL,
    ma_code character varying(50) NOT NULL,
    noi_dung text NOT NULL,
    loai_cau_hoi character varying(20) NOT NULL,
    bat_buoc boolean DEFAULT true NOT NULL,
    thu_tu integer NOT NULL,
    don_vi character varying(30),
    gia_tri_nho_nhat numeric,
    gia_tri_lon_nhat numeric,
    ma_cau_hoi_cha bigint,
    dieu_kien_hien_thi jsonb,
    CONSTRAINT ck_cau_hoi_cha CHECK ((ma_cau_hoi_cha <> ma_cau_hoi)),
    CONSTRAINT ck_cau_hoi_code CHECK (((ma_code)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_cau_hoi_dieu_kien CHECK (((dieu_kien_hien_thi IS NULL) OR ((ma_cau_hoi_cha IS NOT NULL) AND (jsonb_typeof(dieu_kien_hien_thi) = 'object'::text)))),
    CONSTRAINT ck_cau_hoi_don_vi CHECK ((btrim((don_vi)::text) <> ''::text)),
    CONSTRAINT ck_cau_hoi_khoang_so CHECK ((((gia_tri_nho_nhat IS NULL) AND (gia_tri_lon_nhat IS NULL) AND (don_vi IS NULL)) OR ((loai_cau_hoi)::text = 'SO'::text))),
    CONSTRAINT ck_cau_hoi_loai CHECK (((loai_cau_hoi)::text = ANY ((ARRAY['CHU'::character varying, 'SO'::character varying, 'NGAY'::character varying, 'CO_KHONG'::character varying, 'CHON_MOT'::character varying, 'CHON_NHIEU'::character varying])::text[]))),
    CONSTRAINT ck_cau_hoi_min_max CHECK ((gia_tri_nho_nhat <= gia_tri_lon_nhat)),
    CONSTRAINT ck_cau_hoi_noi_dung CHECK ((btrim(noi_dung) <> ''::text)),
    CONSTRAINT ck_cau_hoi_thu_tu CHECK ((thu_tu >= 1))
);


--
-- Name: cauhoi_ma_cau_hoi_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.cauhoi ALTER COLUMN ma_cau_hoi ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.cauhoi_ma_cau_hoi_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cautraloi; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cautraloi (
    ma_cau_tra_loi bigint NOT NULL,
    ma_phieu bigint NOT NULL,
    ma_mau bigint NOT NULL,
    ma_cau_hoi bigint NOT NULL,
    loai_cau_hoi character varying(20) NOT NULL,
    gia_tri_chu text,
    gia_tri_so numeric,
    gia_tri_ngay date,
    gia_tri_co_khong boolean,
    ma_lua_chon bigint,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_cau_tra_loi_gia_tri CHECK (((num_nonnulls(gia_tri_chu, gia_tri_so, gia_tri_ngay, gia_tri_co_khong, ma_lua_chon) =
CASE
    WHEN ((loai_cau_hoi)::text = 'CHON_NHIEU'::text) THEN 0
    ELSE 1
END) AND
CASE loai_cau_hoi
    WHEN 'CHU'::text THEN ((gia_tri_chu IS NOT NULL) AND (btrim(gia_tri_chu) <> ''::text))
    WHEN 'SO'::text THEN ((gia_tri_so IS NOT NULL) AND (gia_tri_so > '-Infinity'::numeric) AND (gia_tri_so < 'Infinity'::numeric))
    WHEN 'NGAY'::text THEN (gia_tri_ngay IS NOT NULL)
    WHEN 'CO_KHONG'::text THEN (gia_tri_co_khong IS NOT NULL)
    WHEN 'CHON_MOT'::text THEN (ma_lua_chon IS NOT NULL)
    WHEN 'CHON_NHIEU'::text THEN true
    ELSE false
END))
);


--
-- Name: cautraloi_ma_cau_tra_loi_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.cautraloi ALTER COLUMN ma_cau_tra_loi ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.cautraloi_ma_cau_tra_loi_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cautraloiluachon; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cautraloiluachon (
    ma_cau_tra_loi bigint NOT NULL,
    ma_cau_hoi bigint NOT NULL,
    loai_cau_hoi character varying(20) DEFAULT 'CHON_NHIEU'::character varying NOT NULL,
    ma_lua_chon bigint NOT NULL,
    CONSTRAINT ck_ctllc_loai CHECK (((loai_cau_hoi)::text = 'CHON_NHIEU'::text))
);


--
-- Name: chidanngungthuoc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chidanngungthuoc (
    ma_chi_dan_ngung bigint NOT NULL,
    ma_don_thuoc bigint NOT NULL,
    thuoc_can_ngung character varying(255) NOT NULL,
    ngung_tu_ngay date,
    thoi_gian_ngung_ngay integer,
    muc_dich character varying(100),
    muc_dich_khac_ghi_ro character varying(255),
    CONSTRAINT ck_chidan_muc_dich CHECK (((muc_dich IS NULL) OR ((muc_dich)::text = ANY ((ARRAY['Test huyet thanh tu than'::character varying, 'Test kich thich'::character varying, 'Khac'::character varying])::text[])))),
    CONSTRAINT ck_chidan_thoi_gian CHECK ((thoi_gian_ngung_ngay >= 0)),
    CONSTRAINT ck_ngung_mucdich_detail CHECK ((((NOT ((muc_dich)::text IS DISTINCT FROM 'Khac'::text)) AND (muc_dich_khac_ghi_ro IS NOT NULL) AND (btrim((muc_dich_khac_ghi_ro)::text) <> ''::text)) OR ((NOT (NOT ((muc_dich)::text IS DISTINCT FROM 'Khac'::text))) AND (muc_dich_khac_ghi_ro IS NULL))))
);


--
-- Name: chidanngungthuoc_ma_chi_dan_ngung_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chidanngungthuoc ALTER COLUMN ma_chi_dan_ngung ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chidanngungthuoc_ma_chi_dan_ngung_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chidinhcanlamsang; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chidinhcanlamsang (
    ma_chi_dinh bigint NOT NULL,
    ma_phien_kham bigint NOT NULL,
    ma_bac_si bigint NOT NULL,
    muc_do_uu_tien character varying(10) DEFAULT 'THUONG'::character varying NOT NULL,
    ly_do_chi_dinh text,
    ghi_chu text,
    trang_thai character varying(20) DEFAULT 'CHO_KET_QUA'::character varying NOT NULL,
    thoi_diem_chi_dinh timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_huy timestamp with time zone,
    ma_nguoi_huy bigint,
    ly_do_huy text,
    CONSTRAINT ck_cdcls_ghi_chu CHECK ((btrim(ghi_chu) <> ''::text)),
    CONSTRAINT ck_cdcls_huy CHECK (((((trang_thai)::text = 'HUY'::text) AND (thoi_diem_huy >= thoi_diem_chi_dinh) AND (ma_nguoi_huy IS NOT NULL)) OR (((trang_thai)::text <> 'HUY'::text) AND (thoi_diem_huy IS NULL) AND (ma_nguoi_huy IS NULL) AND (ly_do_huy IS NULL)))),
    CONSTRAINT ck_cdcls_ly_do CHECK ((btrim(ly_do_chi_dinh) <> ''::text)),
    CONSTRAINT ck_cdcls_ly_do_huy CHECK ((btrim(ly_do_huy) <> ''::text)),
    CONSTRAINT ck_cdcls_thoi_gian CHECK ((thoi_diem_cap_nhat >= thoi_diem_chi_dinh)),
    CONSTRAINT ck_cdcls_trang_thai CHECK (((trang_thai)::text = ANY ((ARRAY['CHO_KET_QUA'::character varying, 'MOT_PHAN'::character varying, 'HOAN_THANH'::character varying, 'HUY'::character varying])::text[]))),
    CONSTRAINT ck_cdcls_uu_tien CHECK (((muc_do_uu_tien)::text = ANY ((ARRAY['THUONG'::character varying, 'KHAN'::character varying])::text[])))
);


--
-- Name: chidinhcanlamsang_ma_chi_dinh_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chidinhcanlamsang ALTER COLUMN ma_chi_dinh ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chidinhcanlamsang_ma_chi_dinh_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chinhanh; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chinhanh (
    ma_chi_nhanh bigint NOT NULL,
    ten_chi_nhanh character varying(150) NOT NULL,
    dia_chi text NOT NULL,
    so_dien_thoai character varying(20),
    trang_thai boolean DEFAULT true NOT NULL,
    CONSTRAINT ck_chi_nhanh_dia_chi CHECK ((btrim(dia_chi) <> ''::text)),
    CONSTRAINT ck_chi_nhanh_sdt CHECK ((btrim((so_dien_thoai)::text) <> ''::text)),
    CONSTRAINT ck_chi_nhanh_ten CHECK ((btrim((ten_chi_nhanh)::text) <> ''::text))
);


--
-- Name: chinhanh_ma_chi_nhanh_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chinhanh ALTER COLUMN ma_chi_nhanh ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chinhanh_ma_chi_nhanh_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chitietchidinhcanlamsang; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chitietchidinhcanlamsang (
    ma_chi_tiet bigint NOT NULL,
    ma_chi_dinh bigint NOT NULL,
    ma_can_lam_sang character varying(30) NOT NULL,
    trang_thai character varying(20) DEFAULT 'CHO_KET_QUA'::character varying NOT NULL,
    ma_ket_qua_can_lam_sang bigint,
    thoi_diem_co_ket_qua timestamp with time zone,
    ghi_chu text,
    CONSTRAINT ck_ctcdcls_ghi_chu CHECK ((btrim(ghi_chu) <> ''::text)),
    CONSTRAINT ck_ctcdcls_ket_qua CHECK (((((trang_thai)::text = 'CO_KET_QUA'::text) AND (ma_ket_qua_can_lam_sang IS NOT NULL) AND (thoi_diem_co_ket_qua IS NOT NULL)) OR (((trang_thai)::text <> 'CO_KET_QUA'::text) AND (ma_ket_qua_can_lam_sang IS NULL) AND (thoi_diem_co_ket_qua IS NULL)))),
    CONSTRAINT ck_ctcdcls_trang_thai CHECK (((trang_thai)::text = ANY ((ARRAY['CHO_KET_QUA'::character varying, 'CO_KET_QUA'::character varying, 'HUY'::character varying])::text[])))
);


--
-- Name: chitietchidinhcanlamsang_ma_chi_tiet_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chitietchidinhcanlamsang ALTER COLUMN ma_chi_tiet ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chitietchidinhcanlamsang_ma_chi_tiet_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chitietdonthuoc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chitietdonthuoc (
    ma_chi_tiet_don_thuoc bigint NOT NULL,
    ma_don_thuoc bigint NOT NULL,
    ma_thuoc character varying(50),
    ten_thuoc_bo_sung character varying(255),
    lieu_dung character varying(100) NOT NULL,
    thoi_gian_dung character varying(100) NOT NULL,
    ma_ke_hoach_dieu_tri character varying(50),
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_ctdt_lieu_dung CHECK ((btrim((lieu_dung)::text) <> ''::text)),
    CONSTRAINT ck_ctdt_ma_ke_hoach_dieu_tri CHECK ((btrim((ma_ke_hoach_dieu_tri)::text) <> ''::text)),
    CONSTRAINT ck_ctdt_mot_thuoc CHECK (((ma_thuoc IS NOT NULL) <> (ten_thuoc_bo_sung IS NOT NULL))),
    CONSTRAINT ck_ctdt_ten_thuoc_bo_sung CHECK ((btrim((ten_thuoc_bo_sung)::text) <> ''::text)),
    CONSTRAINT ck_ctdt_thoi_gian_dung CHECK ((btrim((thoi_gian_dung)::text) <> ''::text))
);


--
-- Name: chitietdonthuoc_ma_chi_tiet_don_thuoc_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chitietdonthuoc ALTER COLUMN ma_chi_tiet_don_thuoc ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chitietdonthuoc_ma_chi_tiet_don_thuoc_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chitietketquanghiemphap; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chitietketquanghiemphap (
    ma_chi_tiet_ket_qua_nghiem_phap bigint NOT NULL,
    ma_phien_nghiem_phap bigint NOT NULL,
    loai_nghiem_phap bigint NOT NULL,
    ket_qua character varying(12),
    nguong_gia_tri_so numeric(12,4),
    nguong_gia_tri_chu text,
    don_vi_do character varying(30),
    diem_ngua_nrs smallint,
    diem_bong_rat_nrs smallint,
    diem_dau_nrs smallint,
    can_nguyen_khac_ten text,
    la_can_nguyen_khac boolean DEFAULT false NOT NULL,
    CONSTRAINT ck_chi_tiet_kqnp_bong_nrs CHECK (((diem_bong_rat_nrs >= 0) AND (diem_bong_rat_nrs <= 10))),
    CONSTRAINT ck_chi_tiet_kqnp_can_nguyen CHECK ((btrim(can_nguyen_khac_ten) <> ''::text)),
    CONSTRAINT ck_chi_tiet_kqnp_dau_nrs CHECK (((diem_dau_nrs >= 0) AND (diem_dau_nrs <= 10))),
    CONSTRAINT ck_chi_tiet_kqnp_don_vi CHECK ((((nguong_gia_tri_so IS NULL) AND (nguong_gia_tri_chu IS NULL)) OR (don_vi_do IS NOT NULL))),
    CONSTRAINT ck_chi_tiet_kqnp_don_vi_val CHECK ((btrim((don_vi_do)::text) <> ''::text)),
    CONSTRAINT ck_chi_tiet_kqnp_ket_qua CHECK (((ket_qua)::text = ANY ((ARRAY['Duong tinh'::character varying, 'Am tinh'::character varying])::text[]))),
    CONSTRAINT ck_chi_tiet_kqnp_ngua_nrs CHECK (((diem_ngua_nrs >= 0) AND (diem_ngua_nrs <= 10))),
    CONSTRAINT ck_chi_tiet_kqnp_nguong CHECK (((nguong_gia_tri_so IS NULL) OR (nguong_gia_tri_chu IS NULL))),
    CONSTRAINT ck_chi_tiet_kqnp_nguong_chu CHECK ((btrim(nguong_gia_tri_chu) <> ''::text)),
    CONSTRAINT ck_chi_tiet_kqnp_nguong_khong_am CHECK ((((don_vi_do)::text <> ALL ((ARRAY['phut'::character varying, 'kg'::character varying, 'nm'::character varying, 'diem'::character varying])::text[])) OR (nguong_gia_tri_so >= (0)::numeric))),
    CONSTRAINT ck_chi_tiet_kqnp_nguong_so CHECK ((nguong_gia_tri_so < 'Infinity'::numeric)),
    CONSTRAINT ck_kqnp_can_nguyen_detail CHECK ((((la_can_nguyen_khac IS TRUE) AND (can_nguyen_khac_ten IS NOT NULL) AND (btrim(can_nguyen_khac_ten) <> ''::text)) OR ((NOT (la_can_nguyen_khac IS TRUE)) AND (can_nguyen_khac_ten IS NULL))))
);


--
-- Name: chitietketquanghiemphap_ma_chi_tiet_ket_qua_nghiem_phap_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chitietketquanghiemphap ALTER COLUMN ma_chi_tiet_ket_qua_nghiem_phap ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chitietketquanghiemphap_ma_chi_tiet_ket_qua_nghiem_phap_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chitiettonthuongcaptinh; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chitiettonthuongcaptinh (
    ma_chi_tiet_ton_thuong_cap_tinh bigint NOT NULL,
    ma_phien_kham bigint NOT NULL,
    dang_ton_thuong character varying,
    dang_ton_thuong_khac text,
    kich_thuoc_max_mm numeric,
    kich_thuoc_min_mm numeric,
    kich_thuoc_dong_deu_mm numeric,
    loai_kich_thuoc character varying,
    thoi_gian_ton_tai_tb numeric,
    dien_bien text,
    so_luong_san_phu integer,
    phu_mach_ben boolean,
    vi_tri text,
    vi_tri_dac_biet_ghi_ro text,
    CONSTRAINT ck_dang_tonthuong_khac CHECK ((((NOT ((dang_ton_thuong)::text IS DISTINCT FROM 'Khac'::text)) AND (dang_ton_thuong_khac IS NOT NULL) AND (btrim(dang_ton_thuong_khac) <> ''::text)) OR ((NOT (NOT ((dang_ton_thuong)::text IS DISTINCT FROM 'Khac'::text))) AND (dang_ton_thuong_khac IS NULL)))),
    CONSTRAINT ck_ton_thuong_cap_kich_thuoc_dong_deu CHECK (((kich_thuoc_dong_deu_mm >= (0)::numeric) AND (kich_thuoc_dong_deu_mm < 'Infinity'::numeric))),
    CONSTRAINT ck_ton_thuong_cap_kich_thuoc_max CHECK (((kich_thuoc_max_mm >= (0)::numeric) AND (kich_thuoc_max_mm < 'Infinity'::numeric))),
    CONSTRAINT ck_ton_thuong_cap_kich_thuoc_min CHECK (((kich_thuoc_min_mm >= (0)::numeric) AND (kich_thuoc_min_mm < 'Infinity'::numeric))),
    CONSTRAINT ck_ton_thuong_cap_min_max CHECK ((kich_thuoc_max_mm >= kich_thuoc_min_mm)),
    CONSTRAINT ck_ton_thuong_cap_so_luong CHECK ((so_luong_san_phu >= 0)),
    CONSTRAINT ck_ton_thuong_cap_thoi_gian CHECK (((thoi_gian_ton_tai_tb >= (0)::numeric) AND (thoi_gian_ton_tai_tb < 'Infinity'::numeric)))
);


--
-- Name: chitiettonthuongcaptinh_ma_chi_tiet_ton_thuong_cap_tinh_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chitiettonthuongcaptinh ALTER COLUMN ma_chi_tiet_ton_thuong_cap_tinh ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chitiettonthuongcaptinh_ma_chi_tiet_ton_thuong_cap_tinh_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chitiettonthuongsanphu; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chitiettonthuongsanphu (
    ma_chi_tiet_ton_thuong bigint NOT NULL,
    ma_phien_kham bigint NOT NULL,
    dang_ton_thuong character varying,
    kich_thuoc numeric,
    thoi_gian_ton_tai numeric,
    thoi_diem timestamp with time zone,
    tinh_trang_dung_thuoc character varying,
    ma_dac_diem_san_phu bigint,
    so_luong integer,
    vi_tri text,
    CONSTRAINT ck_san_phu_kich_thuoc CHECK (((kich_thuoc >= (0)::numeric) AND (kich_thuoc < 'Infinity'::numeric))),
    CONSTRAINT ck_san_phu_so_luong CHECK ((so_luong >= 0)),
    CONSTRAINT ck_san_phu_thoi_gian CHECK (((thoi_gian_ton_tai >= (0)::numeric) AND (thoi_gian_ton_tai < 'Infinity'::numeric)))
);


--
-- Name: chitiettonthuongsanphu_ma_chi_tiet_ton_thuong_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chitiettonthuongsanphu ALTER COLUMN ma_chi_tiet_ton_thuong ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chitiettonthuongsanphu_ma_chi_tiet_ton_thuong_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: chukytheodoiuas7; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chukytheodoiuas7 (
    ma_chu_ky bigint NOT NULL,
    ma_benh_nhan bigint NOT NULL,
    ngay_bat_dau date NOT NULL,
    ngay_ket_thuc date NOT NULL,
    trang_thai_chu_ky character varying(50) DEFAULT 'DANG_THEO_DOI'::character varying,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_chukyuas7_ngay CHECK ((ngay_ket_thuc = (ngay_bat_dau + 6)))
);


--
-- Name: chukytheodoiuas7_ma_chu_ky_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.chukytheodoiuas7 ALTER COLUMN ma_chu_ky ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.chukytheodoiuas7_ma_chu_ky_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: dacdiemsanphu; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dacdiemsanphu (
    ma_dac_diem_san_phu bigint NOT NULL,
    ten_dac_diem character varying(150) NOT NULL,
    mo_ta text,
    CONSTRAINT dacdiemsanphu_ten_dac_diem_check CHECK ((btrim((ten_dac_diem)::text) <> ''::text))
);


--
-- Name: dacdiemsanphu_ma_dac_diem_san_phu_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.dacdiemsanphu ALTER COLUMN ma_dac_diem_san_phu ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.dacdiemsanphu_ma_dac_diem_san_phu_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: danhgiamucdohoatdongbenh; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.danhgiamucdohoatdongbenh (
    ma_danh_gia_hoat_dong bigint NOT NULL,
    ma_phien_kham_man bigint NOT NULL,
    du_du_lieu_7_ngay boolean DEFAULT true,
    ma_nguoi_danh_gia bigint,
    thoi_diem_danh_gia timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    hss7_san_phu_khong_dung_thuoc smallint,
    hss7_san_phu_dung_thuoc_deu smallint,
    hss7_san_phu_dung_thuoc_khong_deu smallint,
    iss7_ngua_khong_dung_thuoc smallint,
    iss7_ngua_dung_thuoc_deu smallint,
    iss7_ngua_dung_thuoc_khong_deu smallint,
    uas7_tong_khong_dung_thuoc smallint,
    uas7_tong_dung_thuoc_deu smallint,
    uas7_tong_dung_thuoc_khong_deu smallint,
    ghi_chu text,
    CONSTRAINT ck_danhgia_hss7_1 CHECK (((hss7_san_phu_khong_dung_thuoc >= 0) AND (hss7_san_phu_khong_dung_thuoc <= 21))),
    CONSTRAINT ck_danhgia_hss7_2 CHECK (((hss7_san_phu_dung_thuoc_deu >= 0) AND (hss7_san_phu_dung_thuoc_deu <= 21))),
    CONSTRAINT ck_danhgia_hss7_3 CHECK (((hss7_san_phu_dung_thuoc_khong_deu >= 0) AND (hss7_san_phu_dung_thuoc_khong_deu <= 21))),
    CONSTRAINT ck_danhgia_iss7_1 CHECK (((iss7_ngua_khong_dung_thuoc >= 0) AND (iss7_ngua_khong_dung_thuoc <= 21))),
    CONSTRAINT ck_danhgia_iss7_2 CHECK (((iss7_ngua_dung_thuoc_deu >= 0) AND (iss7_ngua_dung_thuoc_deu <= 21))),
    CONSTRAINT ck_danhgia_iss7_3 CHECK (((iss7_ngua_dung_thuoc_khong_deu >= 0) AND (iss7_ngua_dung_thuoc_khong_deu <= 21))),
    CONSTRAINT ck_danhgia_uas7_1 CHECK (((uas7_tong_khong_dung_thuoc >= 0) AND (uas7_tong_khong_dung_thuoc <= 42))),
    CONSTRAINT ck_danhgia_uas7_2 CHECK (((uas7_tong_dung_thuoc_deu >= 0) AND (uas7_tong_dung_thuoc_deu <= 42))),
    CONSTRAINT ck_danhgia_uas7_3 CHECK (((uas7_tong_dung_thuoc_khong_deu >= 0) AND (uas7_tong_dung_thuoc_khong_deu <= 42)))
);


--
-- Name: danhgiamucdohoatdongbenh_ma_danh_gia_hoat_dong_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.danhgiamucdohoatdongbenh ALTER COLUMN ma_danh_gia_hoat_dong ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.danhgiamucdohoatdongbenh_ma_danh_gia_hoat_dong_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: danhmuccanlamsang; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.danhmuccanlamsang (
    ma_can_lam_sang character varying(30) NOT NULL,
    ten character varying(200) NOT NULL,
    nhom character varying(100),
    pham_vi character varying(6) DEFAULT 'CA_HAI'::character varying NOT NULL,
    cot_ket_qua text[],
    dang_su_dung boolean DEFAULT true NOT NULL,
    mo_ta text,
    CONSTRAINT ck_dmcls_ma CHECK (((ma_can_lam_sang)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_dmcls_nhom CHECK ((btrim((nhom)::text) <> ''::text)),
    CONSTRAINT ck_dmcls_pham_vi CHECK (((pham_vi)::text = ANY ((ARRAY['CAP'::character varying, 'MAN'::character varying, 'CA_HAI'::character varying])::text[]))),
    CONSTRAINT ck_dmcls_ten CHECK ((btrim((ten)::text) <> ''::text))
);


--
-- Name: danhmucloaimau; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.danhmucloaimau (
    ma_loai_mau character varying(30) NOT NULL,
    ten_loai character varying(150) NOT NULL,
    mo_ta text,
    CONSTRAINT ck_danh_muc_loai_mau_ma CHECK (((ma_loai_mau)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_danh_muc_loai_mau_ten CHECK ((btrim((ten_loai)::text) <> ''::text))
);


--
-- Name: danhmucloaithongbao; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.danhmucloaithongbao (
    ma_loai_thong_bao character varying(30) NOT NULL,
    ten_loai character varying(150) NOT NULL,
    mo_ta text,
    CONSTRAINT ck_danh_muc_loai_thong_bao_ma CHECK (((ma_loai_thong_bao)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_danh_muc_loai_thong_bao_ten CHECK ((btrim((ten_loai)::text) <> ''::text))
);


--
-- Name: dauhieusinhton; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dauhieusinhton (
    ma_dau_hieu_sinh_ton bigint NOT NULL,
    ma_phien_kham bigint NOT NULL,
    ma_bac_si bigint,
    thoi_diem timestamp with time zone,
    tri_giac character varying,
    nhiet_do numeric,
    spo2 numeric,
    mach numeric,
    huyet_ap_tam_thu numeric,
    huyet_ap_tam_truong numeric,
    nhip_tho numeric,
    bat_thuong_co_quan_khac boolean,
    bat_thuong_co_quan_khac_ghi_ro text,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_detail_bat_thuong_co_quan_khac CHECK ((((bat_thuong_co_quan_khac IS TRUE) AND (bat_thuong_co_quan_khac_ghi_ro IS NOT NULL) AND (btrim(bat_thuong_co_quan_khac_ghi_ro) <> ''::text)) OR ((NOT (bat_thuong_co_quan_khac IS TRUE)) AND (bat_thuong_co_quan_khac_ghi_ro IS NULL)))),
    CONSTRAINT ck_dhst_bat_thuong_ghi_ro CHECK ((btrim(bat_thuong_co_quan_khac_ghi_ro) <> ''::text)),
    CONSTRAINT ck_dhst_huyet_ap_tam_thu CHECK (((huyet_ap_tam_thu >= (0)::numeric) AND (huyet_ap_tam_thu < 'Infinity'::numeric))),
    CONSTRAINT ck_dhst_huyet_ap_tam_truong CHECK (((huyet_ap_tam_truong >= (0)::numeric) AND (huyet_ap_tam_truong < 'Infinity'::numeric))),
    CONSTRAINT ck_dhst_mach CHECK (((mach >= (0)::numeric) AND (mach < 'Infinity'::numeric))),
    CONSTRAINT ck_dhst_nhiet_do CHECK (((nhiet_do > '-Infinity'::numeric) AND (nhiet_do < 'Infinity'::numeric))),
    CONSTRAINT ck_dhst_nhip_tho CHECK (((nhip_tho >= (0)::numeric) AND (nhip_tho < 'Infinity'::numeric))),
    CONSTRAINT ck_dhst_spo2 CHECK (((spo2 >= (0)::numeric) AND (spo2 <= (100)::numeric)))
);


--
-- Name: dauhieusinhton_ma_dau_hieu_sinh_ton_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.dauhieusinhton ALTER COLUMN ma_dau_hieu_sinh_ton ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.dauhieusinhton_ma_dau_hieu_sinh_ton_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: donthuoc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.donthuoc (
    ma_don_thuoc bigint NOT NULL,
    ma_ho_so bigint NOT NULL,
    ngay_ke_don date DEFAULT CURRENT_DATE NOT NULL,
    trang_thai_don character varying(50) DEFAULT 'DANG_DIEU_TRI'::character varying,
    ghi_chu_dieu_tri text,
    ngung_thuoc_lan_sau boolean DEFAULT false,
    thuoc_can_ngung_truoc_tai_kham text,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ma_phien_kham bigint NOT NULL,
    CONSTRAINT ck_donthuoc_ngung_detail CHECK ((((ngung_thuoc_lan_sau IS TRUE) AND (thuoc_can_ngung_truoc_tai_kham IS NOT NULL) AND (btrim(thuoc_can_ngung_truoc_tai_kham) <> ''::text)) OR ((NOT (ngung_thuoc_lan_sau IS TRUE)) AND (thuoc_can_ngung_truoc_tai_kham IS NULL)))),
    CONSTRAINT ck_donthuoc_trang_thai CHECK (((trang_thai_don)::text = ANY ((ARRAY['DANG_DIEU_TRI'::character varying, 'HOAN_THANH'::character varying, 'HUY'::character varying])::text[])))
);


--
-- Name: donthuoc_ma_don_thuoc_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.donthuoc ALTER COLUMN ma_don_thuoc ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.donthuoc_ma_don_thuoc_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: dottonthuongda; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dottonthuongda (
    ma_dot_ton_thuong_da bigint NOT NULL,
    ma_benh_nhan bigint NOT NULL,
    ma_ho_so_man bigint,
    ten_dot_ton_thuong_da character varying(255),
    thoi_diem_xuat_hien timestamp with time zone,
    hoan_canh_xuat_hien character varying(255),
    hoan_canh_xuat_hien_khac text,
    ten_thuoc_dung_gan_thoi_diem_xuat_hien character varying(255),
    thoi_gian_dung_thuoc_truoc_khi_xuat_hien character varying(100),
    don_vi_thoi_gian character varying(50),
    chi_tiet_dot_ton_thuong text,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_dottonthuongda_hoancanh CHECK ((((NOT ((hoan_canh_xuat_hien)::text IS DISTINCT FROM 'Khac'::text)) AND (hoan_canh_xuat_hien_khac IS NOT NULL) AND (btrim(hoan_canh_xuat_hien_khac) <> ''::text)) OR ((NOT (NOT ((hoan_canh_xuat_hien)::text IS DISTINCT FROM 'Khac'::text))) AND (hoan_canh_xuat_hien_khac IS NULL))))
);


--
-- Name: dottonthuongda_ma_dot_ton_thuong_da_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.dottonthuongda ALTER COLUMN ma_dot_ton_thuong_da ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.dottonthuongda_ma_dot_ton_thuong_da_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: hoancanhkhoiphatdiung; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hoancanhkhoiphatdiung (
    ma_hoan_canh_khoi_phat bigint NOT NULL,
    ma_ho_so bigint NOT NULL,
    thuc_an_nghi_ngo text,
    thuc_an_thoi_gian numeric,
    thuc_an_tung_bi boolean,
    thuc_an_loai_tien_su character varying,
    thuc_an_tien_su_ghi_ro text,
    thuoc_nghi_ngo text,
    thuoc_thoi_gian numeric,
    thuoc_tung_bi boolean,
    thuoc_loai_tien_su character varying,
    thuoc_tien_su_ghi_ro text,
    con_trung_nghi_ngo text,
    con_trung_thoi_gian numeric,
    con_trung_tung_bi boolean,
    con_trung_loai_tien_su character varying,
    con_trung_tien_su_ghi_ro text,
    khac_nghi_ngo text,
    khac_thoi_gian numeric,
    khac_tung_bi boolean,
    khac_loai_tien_su character varying,
    khac_tien_su_ghi_ro text,
    CONSTRAINT ck_hoan_canh_con_trung_thoi_gian CHECK (((con_trung_thoi_gian >= (0)::numeric) AND (con_trung_thoi_gian < 'Infinity'::numeric))),
    CONSTRAINT ck_hoan_canh_khac_thoi_gian CHECK (((khac_thoi_gian >= (0)::numeric) AND (khac_thoi_gian < 'Infinity'::numeric))),
    CONSTRAINT ck_hoan_canh_thuc_an_thoi_gian CHECK (((thuc_an_thoi_gian >= (0)::numeric) AND (thuc_an_thoi_gian < 'Infinity'::numeric))),
    CONSTRAINT ck_hoan_canh_thuoc_thoi_gian CHECK (((thuoc_thoi_gian >= (0)::numeric) AND (thuoc_thoi_gian < 'Infinity'::numeric))),
    CONSTRAINT ck_hoancanh_con_trung_tiensu CHECK ((((con_trung_tung_bi IS TRUE) AND (con_trung_tien_su_ghi_ro IS NOT NULL) AND (btrim(con_trung_tien_su_ghi_ro) <> ''::text)) OR ((NOT (con_trung_tung_bi IS TRUE)) AND (con_trung_tien_su_ghi_ro IS NULL)))),
    CONSTRAINT ck_hoancanh_khac_tiensu CHECK ((((khac_tung_bi IS TRUE) AND (khac_tien_su_ghi_ro IS NOT NULL) AND (btrim(khac_tien_su_ghi_ro) <> ''::text)) OR ((NOT (khac_tung_bi IS TRUE)) AND (khac_tien_su_ghi_ro IS NULL)))),
    CONSTRAINT ck_hoancanh_thuc_an_tiensu CHECK ((((thuc_an_tung_bi IS TRUE) AND (thuc_an_tien_su_ghi_ro IS NOT NULL) AND (btrim(thuc_an_tien_su_ghi_ro) <> ''::text)) OR ((NOT (thuc_an_tung_bi IS TRUE)) AND (thuc_an_tien_su_ghi_ro IS NULL)))),
    CONSTRAINT ck_hoancanh_thuoc_tiensu CHECK ((((thuoc_tung_bi IS TRUE) AND (thuoc_tien_su_ghi_ro IS NOT NULL) AND (btrim(thuoc_tien_su_ghi_ro) <> ''::text)) OR ((NOT (thuoc_tung_bi IS TRUE)) AND (thuoc_tien_su_ghi_ro IS NULL))))
);


--
-- Name: hoancanhkhoiphatdiung_ma_hoan_canh_khoi_phat_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.hoancanhkhoiphatdiung ALTER COLUMN ma_hoan_canh_khoi_phat ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.hoancanhkhoiphatdiung_ma_hoan_canh_khoi_phat_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: hosobenhan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hosobenhan (
    ma_ho_so bigint NOT NULL,
    ma_benh_nhan bigint NOT NULL,
    loai_benh_an text NOT NULL,
    ma_subtype_cap bigint GENERATED ALWAYS AS (
CASE
    WHEN (loai_benh_an = 'CAP'::text) THEN ma_ho_so
    ELSE NULL::bigint
END) STORED,
    ma_subtype_man bigint GENERATED ALWAYS AS (
CASE
    WHEN (loai_benh_an = 'MAN'::text) THEN ma_ho_so
    ELSE NULL::bigint
END) STORED,
    thoi_diem_kham_lan_dau timestamp with time zone,
    ngay_bat_dau_dieu_tri_ngoai_tru date,
    ngay_ket_thuc_dieu_tri_ngoai_tru date,
    chan_doan_tuyen_truoc text,
    chan_doan_ban_dau_phong_kham text,
    ket_qua_dieu_tri_bao_hiem text,
    thoi_gian_khoi_phat_tuan numeric(12,2),
    trang_thai text DEFAULT 'draft'::text NOT NULL,
    tien_su_gia_dinh text,
    tien_su_gia_dinh_ghi_ro text,
    da_dieu_tri_truoc_kham boolean,
    thoi_diem_huy timestamp with time zone,
    ma_nguoi_huy bigint,
    ly_do_huy text,
    ma_mau_ban_dau bigint,
    CONSTRAINT ck_hoso_giadinh_detail CHECK ((((NOT (tien_su_gia_dinh IS DISTINCT FROM 'Co'::text)) AND (tien_su_gia_dinh_ghi_ro IS NOT NULL) AND (btrim(tien_su_gia_dinh_ghi_ro) <> ''::text)) OR ((NOT (NOT (tien_su_gia_dinh IS DISTINCT FROM 'Co'::text))) AND (tien_su_gia_dinh_ghi_ro IS NULL)))),
    CONSTRAINT ck_hoso_mau_ban_dau CHECK (((loai_benh_an = 'TUY_CHINH'::text) = (ma_mau_ban_dau IS NOT NULL))),
    CONSTRAINT ck_hosobenhan_huy CHECK (((thoi_diem_huy IS NULL) OR (trang_thai = 'cancelled'::text))),
    CONSTRAINT ck_hosobenhan_huy_chi_tiet CHECK ((((ma_nguoi_huy IS NULL) AND (ly_do_huy IS NULL)) OR (thoi_diem_huy IS NOT NULL))),
    CONSTRAINT ck_hosobenhan_ket_qua CHECK ((ket_qua_dieu_tri_bao_hiem = ANY (ARRAY['Khoi benh'::text, 'Do'::text, 'Khong do'::text, 'Nang hon'::text, 'Chet'::text, 'Bien chung'::text]))),
    CONSTRAINT ck_hosobenhan_loai CHECK ((loai_benh_an = ANY (ARRAY['CAP'::text, 'MAN'::text, 'TUY_CHINH'::text]))),
    CONSTRAINT ck_hosobenhan_ly_do_huy CHECK ((btrim(ly_do_huy) <> ''::text)),
    CONSTRAINT ck_hosobenhan_ngay_dieu_tri CHECK ((ngay_ket_thuc_dieu_tri_ngoai_tru >= ngay_bat_dau_dieu_tri_ngoai_tru)),
    CONSTRAINT ck_hosobenhan_thoi_gian CHECK (((thoi_gian_khoi_phat_tuan >= (0)::numeric) AND (thoi_gian_khoi_phat_tuan < 'Infinity'::numeric))),
    CONSTRAINT ck_hosobenhan_tien_su_gia_dinh CHECK ((tien_su_gia_dinh = ANY (ARRAY['Co'::text, 'Khong'::text, 'Khong ro'::text]))),
    CONSTRAINT ck_hosobenhan_trang_thai CHECK ((trang_thai = ANY (ARRAY['draft'::text, 'pending'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text])))
);


--
-- Name: hosobenhan_ma_ho_so_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.hosobenhan ALTER COLUMN ma_ho_so ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.hosobenhan_ma_ho_so_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ketquacanlamsang; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ketquacanlamsang (
    ma_ket_qua_can_lam_sang bigint NOT NULL,
    ma_phien_kham bigint NOT NULL,
    loai_ket_qua_can_lam_sang character varying(3) NOT NULL,
    wbc numeric(12,4),
    crp numeric(12,4),
    ige_toan_phan numeric(12,4),
    can_lam_sang_khac_ghi_chu text,
    xet_nghiem_khac text,
    thoi_diem_thuc_hien timestamp with time zone,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ma_subtype_cap bigint GENERATED ALWAYS AS (
CASE
    WHEN ((loai_ket_qua_can_lam_sang)::text = 'CAP'::text) THEN ma_ket_qua_can_lam_sang
    ELSE NULL::bigint
END) STORED,
    ma_subtype_man bigint GENERATED ALWAYS AS (
CASE
    WHEN ((loai_ket_qua_can_lam_sang)::text = 'MAN'::text) THEN ma_ket_qua_can_lam_sang
    ELSE NULL::bigint
END) STORED,
    CONSTRAINT ck_kqcls_crp CHECK (((crp >= (0)::numeric) AND (crp < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_ige CHECK (((ige_toan_phan >= (0)::numeric) AND (ige_toan_phan < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_loai CHECK (((loai_ket_qua_can_lam_sang)::text = ANY ((ARRAY['CAP'::character varying, 'MAN'::character varying])::text[]))),
    CONSTRAINT ck_kqcls_wbc CHECK (((wbc >= (0)::numeric) AND (wbc < 'Infinity'::numeric)))
);


--
-- Name: ketquacanlamsang_ma_ket_qua_can_lam_sang_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ketquacanlamsang ALTER COLUMN ma_ket_qua_can_lam_sang ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ketquacanlamsang_ma_ket_qua_can_lam_sang_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ketquacanlamsangcap; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ketquacanlamsangcap (
    ma_ket_qua_can_lam_sang bigint NOT NULL,
    loai_ket_qua_can_lam_sang character varying(3) GENERATED ALWAYS AS ('CAP'::character varying(3)) STORED,
    lym numeric(12,4),
    neu numeric(12,4),
    plt numeric(12,4),
    tryptase_cap numeric(12,4),
    tryptase_nen numeric(12,4),
    nlr numeric GENERATED ALWAYS AS (round((neu / NULLIF(lym, (0)::numeric)), 6)) STORED,
    plr numeric GENERATED ALWAYS AS (round((plt / NULLIF(lym, (0)::numeric)), 6)) STORED,
    CONSTRAINT ck_kqcls_cap_lym CHECK (((lym >= (0)::numeric) AND (lym < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_cap_neu CHECK (((neu >= (0)::numeric) AND (neu < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_cap_plt CHECK (((plt >= (0)::numeric) AND (plt < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_cap_tryptase_cap CHECK (((tryptase_cap >= (0)::numeric) AND (tryptase_cap < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_cap_tryptase_nen CHECK (((tryptase_nen >= (0)::numeric) AND (tryptase_nen < 'Infinity'::numeric)))
);


--
-- Name: ketquacanlamsangman; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ketquacanlamsangman (
    ma_ket_qua_can_lam_sang bigint NOT NULL,
    loai_ket_qua_can_lam_sang character varying(3) GENERATED ALWAYS AS ('MAN'::character varying(3)) STORED,
    test_huyet_thanh_tu_than character varying(12),
    ige_khang_tpo_ket_qua character varying(12),
    bat_ket_qua character varying(12),
    ige_khang_il24_ket_qua character varying(12),
    asst_duong_kinh_mm numeric(12,4),
    eo numeric(12,4),
    ba_bach_cau numeric(12,4),
    anti_tpo numeric(12,4),
    tsh numeric(12,4),
    ft4 numeric(12,4),
    ft3 numeric(12,4),
    mau_lang_2h numeric(12,4),
    mau_lang_1h numeric(12,4),
    ana_hep2 character varying(12),
    sieu_am_tuyen_giap text,
    CONSTRAINT ck_kqcls_man_ana CHECK (((ana_hep2)::text = ANY ((ARRAY['Duong tinh'::character varying, 'Am tinh'::character varying])::text[]))),
    CONSTRAINT ck_kqcls_man_anti_tpo CHECK (((anti_tpo >= (0)::numeric) AND (anti_tpo < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_asst CHECK (((asst_duong_kinh_mm >= (0)::numeric) AND (asst_duong_kinh_mm < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_asst_logic CHECK (((asst_duong_kinh_mm IS NULL) OR (NOT ((test_huyet_thanh_tu_than)::text IS DISTINCT FROM 'Duong tinh'::text)))),
    CONSTRAINT ck_kqcls_man_ba CHECK (((ba_bach_cau >= (0)::numeric) AND (ba_bach_cau < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_bat CHECK (((bat_ket_qua)::text = ANY ((ARRAY['Duong tinh'::character varying, 'Am tinh'::character varying, 'Chua lam'::character varying])::text[]))),
    CONSTRAINT ck_kqcls_man_eo CHECK (((eo >= (0)::numeric) AND (eo < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_ft3 CHECK (((ft3 >= (0)::numeric) AND (ft3 < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_ft4 CHECK (((ft4 >= (0)::numeric) AND (ft4 < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_ige_il24 CHECK (((ige_khang_il24_ket_qua)::text = ANY ((ARRAY['Duong tinh'::character varying, 'Am tinh'::character varying, 'Chua lam'::character varying])::text[]))),
    CONSTRAINT ck_kqcls_man_ige_tpo CHECK (((ige_khang_tpo_ket_qua)::text = ANY ((ARRAY['Duong tinh'::character varying, 'Am tinh'::character varying, 'Chua lam'::character varying])::text[]))),
    CONSTRAINT ck_kqcls_man_ml_1h CHECK (((mau_lang_1h >= (0)::numeric) AND (mau_lang_1h < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_ml_2h CHECK (((mau_lang_2h >= (0)::numeric) AND (mau_lang_2h < 'Infinity'::numeric))),
    CONSTRAINT ck_kqcls_man_test_ht CHECK (((test_huyet_thanh_tu_than)::text = ANY ((ARRAY['Duong tinh'::character varying, 'Am tinh'::character varying, 'Chua lam'::character varying])::text[]))),
    CONSTRAINT ck_kqcls_man_tsh CHECK (((tsh >= (0)::numeric) AND (tsh < 'Infinity'::numeric)))
);


--
-- Name: ketquaproms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ketquaproms (
    ma_ket_qua_proms bigint NOT NULL,
    ma_phien_kham_man bigint NOT NULL,
    uct_diem smallint,
    aect_diem smallint,
    act_diem_legacy smallint,
    dlqi_diem smallint,
    cu_q2ol_diem numeric(5,2),
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_proms_act CHECK (((act_diem_legacy >= 0) AND (act_diem_legacy <= 16))),
    CONSTRAINT ck_proms_aect CHECK (((aect_diem >= 0) AND (aect_diem <= 16))),
    CONSTRAINT ck_proms_cu_q2ol CHECK ((cu_q2ol_diem >= (0)::numeric)),
    CONSTRAINT ck_proms_dlqi CHECK (((dlqi_diem >= 0) AND (dlqi_diem <= 30))),
    CONSTRAINT ck_proms_uct CHECK (((uct_diem >= 0) AND (uct_diem <= 16)))
);


--
-- Name: ketquaproms_ma_ket_qua_proms_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ketquaproms ALTER COLUMN ma_ket_qua_proms ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ketquaproms_ma_ket_qua_proms_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: khoaphong; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.khoaphong (
    ma_khoa_phong bigint NOT NULL,
    ten_khoa_phong character varying(150) NOT NULL,
    loai_khoa character varying(50) NOT NULL,
    mo_ta text,
    ma_chi_nhanh bigint NOT NULL,
    CONSTRAINT ck_khoa_phong_loai CHECK ((btrim((loai_khoa)::text) <> ''::text)),
    CONSTRAINT ck_khoa_phong_ten CHECK ((btrim((ten_khoa_phong)::text) <> ''::text))
);


--
-- Name: khoaphong_ma_khoa_phong_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.khoaphong ALTER COLUMN ma_khoa_phong ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.khoaphong_ma_khoa_phong_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: loainghiemphap; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.loainghiemphap (
    ma_nghiem_phap bigint NOT NULL,
    ten_nghiem_phap character varying(150) NOT NULL,
    phuong_phap_thuc_hien text,
    thoi_gian_chuan numeric(10,2),
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    la_can_nguyen_khac boolean DEFAULT false NOT NULL,
    CONSTRAINT ck_loai_nghiem_phap_ten CHECK ((btrim((ten_nghiem_phap)::text) <> ''::text)),
    CONSTRAINT ck_loai_nghiem_phap_thoi_gian CHECK ((thoi_diem_cap_nhat >= thoi_diem_tao)),
    CONSTRAINT ck_loai_nghiem_phap_thoi_gian_chuan CHECK (((thoi_gian_chuan >= (0)::numeric) AND (thoi_gian_chuan < 'Infinity'::numeric)))
);


--
-- Name: loainghiemphap_ma_nghiem_phap_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.loainghiemphap ALTER COLUMN ma_nghiem_phap ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.loainghiemphap_ma_nghiem_phap_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: luachon; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.luachon (
    ma_lua_chon bigint NOT NULL,
    ma_cau_hoi bigint NOT NULL,
    loai_cau_hoi character varying(20) NOT NULL,
    ma_code character varying(50) NOT NULL,
    noi_dung text NOT NULL,
    thu_tu integer NOT NULL,
    CONSTRAINT ck_lua_chon_code CHECK (((ma_code)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_lua_chon_loai CHECK (((loai_cau_hoi)::text = ANY ((ARRAY['CHON_MOT'::character varying, 'CHON_NHIEU'::character varying])::text[]))),
    CONSTRAINT ck_lua_chon_noi_dung CHECK ((btrim(noi_dung) <> ''::text)),
    CONSTRAINT ck_lua_chon_thu_tu CHECK ((thu_tu >= 1))
);


--
-- Name: luachon_ma_lua_chon_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.luachon ALTER COLUMN ma_lua_chon ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.luachon_ma_lua_chon_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: makhoiphuc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.makhoiphuc (
    ma_khoi_phuc bigint NOT NULL,
    ma_tai_khoan bigint NOT NULL,
    ma_hash bytea NOT NULL,
    kenh_gui character varying(10) NOT NULL,
    dia_chi_nhan character varying(255) NOT NULL,
    dia_chi_ip inet,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_het_han timestamp with time zone NOT NULL,
    so_lan_nhap_sai smallint DEFAULT 0 NOT NULL,
    thoi_diem_su_dung timestamp with time zone,
    thoi_diem_vo_hieu timestamp with time zone,
    ly_do_vo_hieu text,
    CONSTRAINT ck_ma_khoi_phuc_dia_chi CHECK (((((kenh_gui)::text = 'SMS'::text) AND ((dia_chi_nhan)::text ~ '^[0-9]{10}$'::text)) OR (((kenh_gui)::text = 'EMAIL'::text) AND ((dia_chi_nhan)::text ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text)))),
    CONSTRAINT ck_ma_khoi_phuc_hash CHECK ((octet_length(ma_hash) = 32)),
    CONSTRAINT ck_ma_khoi_phuc_het_han CHECK ((thoi_diem_het_han > thoi_diem_tao)),
    CONSTRAINT ck_ma_khoi_phuc_kenh CHECK (((kenh_gui)::text = ANY ((ARRAY['SMS'::character varying, 'EMAIL'::character varying])::text[]))),
    CONSTRAINT ck_ma_khoi_phuc_ly_do CHECK ((ly_do_vo_hieu = ANY (ARRAY['CAP_MA_MOI'::text, 'NHAP_SAI_QUA_SO_LAN'::text]))),
    CONSTRAINT ck_ma_khoi_phuc_nhap_sai CHECK (((so_lan_nhap_sai >= 0) AND (so_lan_nhap_sai <= 5))),
    CONSTRAINT ck_ma_khoi_phuc_su_dung CHECK ((thoi_diem_su_dung >= thoi_diem_tao)),
    CONSTRAINT ck_ma_khoi_phuc_vo_hieu CHECK ((((thoi_diem_vo_hieu IS NULL) AND (ly_do_vo_hieu IS NULL)) OR ((thoi_diem_vo_hieu IS NOT NULL) AND (ly_do_vo_hieu IS NOT NULL) AND (thoi_diem_vo_hieu >= thoi_diem_tao) AND (thoi_diem_su_dung IS NULL))))
);


--
-- Name: makhoiphuc_ma_khoi_phuc_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.makhoiphuc ALTER COLUMN ma_khoi_phuc ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.makhoiphuc_ma_khoi_phuc_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: maubieu_ma_mau_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.maubieu ALTER COLUMN ma_mau ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.maubieu_ma_mau_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: nguoi; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nguoi (
    ma_nguoi bigint NOT NULL,
    ho_ten character varying(150) NOT NULL,
    ngay_sinh date,
    gioi_tinh character varying(3),
    so_dien_thoai character varying(10) NOT NULL,
    dia_chi_tinh_tp character varying(100),
    dia_chi_xa_phuong character varying(100),
    dia_chi_so_nha_thon_pho character varying(255),
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    duong_dan_anh_dai_dien character varying(500),
    CONSTRAINT ck_nguoi_anh_dai_dien CHECK (((duong_dan_anh_dai_dien IS NULL) OR ((btrim((duong_dan_anh_dai_dien)::text) <> ''::text) AND ((duong_dan_anh_dai_dien)::text !~ '(^/|://|[?#]|(^|/)[.][.](/|$)|[[:cntrl:]])'::text)))),
    CONSTRAINT ck_nguoi_gioi_tinh CHECK (((gioi_tinh)::text = ANY ((ARRAY['Nam'::character varying, 'Nu'::character varying])::text[]))),
    CONSTRAINT ck_nguoi_ho_ten CHECK ((btrim((ho_ten)::text) <> ''::text)),
    CONSTRAINT ck_nguoi_ngay_sinh CHECK ((ngay_sinh <= CURRENT_DATE)),
    CONSTRAINT ck_nguoi_sdt CHECK (((so_dien_thoai)::text ~ '^[0-9]{10}$'::text)),
    CONSTRAINT ck_nguoi_thoi_gian CHECK ((thoi_diem_cap_nhat >= thoi_diem_tao))
);


--
-- Name: nguoi_ma_nguoi_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.nguoi ALTER COLUMN ma_nguoi ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.nguoi_ma_nguoi_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: nhanvien; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nhanvien (
    ma_nhan_vien bigint NOT NULL,
    ma_chi_nhanh bigint NOT NULL,
    ma_khoa_phong bigint,
    ma_phong_kham bigint,
    CONSTRAINT ck_nv_phong_can_khoa CHECK (((ma_phong_kham IS NULL) OR (ma_khoa_phong IS NOT NULL)))
);


--
-- Name: nhatkyaashangngay; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nhatkyaashangngay (
    ma_nhat_ky_aas bigint NOT NULL,
    ma_benh_nhan bigint NOT NULL,
    ma_ho_so_man bigint,
    ngay_theo_doi date NOT NULL,
    co_dot_sung_phu boolean DEFAULT false NOT NULL,
    thoi_diem_xuat_hien character varying(50),
    muc_kho_chiu smallint,
    han_che_hoat_dong smallint,
    anh_huong_ngoai_hinh smallint,
    do_nang_tong_the smallint,
    diem_aas_ngay smallint GENERATED ALWAYS AS (
CASE
    WHEN (co_dot_sung_phu = true) THEN ((((muc_kho_chiu + han_che_hoat_dong) + anh_huong_ngoai_hinh) + do_nang_tong_the))::integer
    ELSE 0
END) STORED,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_aas_day_du_diem CHECK (((co_dot_sung_phu AND (muc_kho_chiu IS NOT NULL) AND (han_che_hoat_dong IS NOT NULL) AND (anh_huong_ngoai_hinh IS NOT NULL) AND (do_nang_tong_the IS NOT NULL)) OR ((NOT co_dot_sung_phu) AND (muc_kho_chiu IS NULL) AND (han_che_hoat_dong IS NULL) AND (anh_huong_ngoai_hinh IS NULL) AND (do_nang_tong_the IS NULL)))),
    CONSTRAINT ck_aas_do_nang CHECK (((do_nang_tong_the >= 0) AND (do_nang_tong_the <= 3))),
    CONSTRAINT ck_aas_han_che CHECK (((han_che_hoat_dong >= 0) AND (han_che_hoat_dong <= 3))),
    CONSTRAINT ck_aas_kho_chiu CHECK (((muc_kho_chiu >= 0) AND (muc_kho_chiu <= 3))),
    CONSTRAINT ck_aas_ngoai_hinh CHECK (((anh_huong_ngoai_hinh >= 0) AND (anh_huong_ngoai_hinh <= 3)))
);


--
-- Name: nhatkyaashangngay_ma_nhat_ky_aas_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.nhatkyaashangngay ALTER COLUMN ma_nhat_ky_aas ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.nhatkyaashangngay_ma_nhat_ky_aas_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: nhatkyuashangngay; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nhatkyuashangngay (
    ma_nhat_ky_uas bigint NOT NULL,
    ma_chu_ky bigint,
    ma_ho_so_man bigint,
    ma_benh_nhan bigint NOT NULL,
    ngay_cham_diem date NOT NULL,
    ngay_thu_may_trong_chu_ky smallint,
    diem_san_phu_hss smallint NOT NULL,
    diem_ngua_iss smallint NOT NULL,
    diem_uas_ngay smallint GENERATED ALWAYS AS ((diem_san_phu_hss + diem_ngua_iss)) STORED,
    trang_thai_dung_thuoc character varying(50),
    trang_thai_ngay character varying(50) DEFAULT 'HOP_LE'::character varying NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ngay_bat_dau_chu_ky date GENERATED ALWAYS AS ((ngay_cham_diem - ((ngay_thu_may_trong_chu_ky)::integer - 1))) STORED,
    CONSTRAINT ck_nhatkyuas_hss CHECK (((diem_san_phu_hss >= 0) AND (diem_san_phu_hss <= 3))),
    CONSTRAINT ck_nhatkyuas_iss CHECK (((diem_ngua_iss >= 0) AND (diem_ngua_iss <= 3))),
    CONSTRAINT ck_nhatkyuas_thu_may CHECK (((ngay_thu_may_trong_chu_ky >= 1) AND (ngay_thu_may_trong_chu_ky <= 7))),
    CONSTRAINT ck_uas_chuky_ngay CHECK (((ma_chu_ky IS NULL) = (ngay_thu_may_trong_chu_ky IS NULL))),
    CONSTRAINT ck_uas_trangthai CHECK (((trang_thai_ngay)::text = ANY ((ARRAY['HOP_LE'::character varying, 'KHONG_HOP_LE'::character varying])::text[])))
);


--
-- Name: nhatkyuashangngay_ma_nhat_ky_uas_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.nhatkyuashangngay ALTER COLUMN ma_nhat_ky_uas ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.nhatkyuashangngay_ma_nhat_ky_uas_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: phanmau; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phanmau (
    ma_phan bigint NOT NULL,
    ma_mau bigint NOT NULL,
    tieu_de character varying(200) NOT NULL,
    mo_ta text,
    thu_tu integer NOT NULL,
    CONSTRAINT ck_phan_mau_thu_tu CHECK ((thu_tu >= 1)),
    CONSTRAINT ck_phan_mau_tieu_de CHECK ((btrim((tieu_de)::text) <> ''::text))
);


--
-- Name: phanmau_ma_phan_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.phanmau ALTER COLUMN ma_phan ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.phanmau_ma_phan_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: phiendangnhap; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phiendangnhap (
    ma_phien_dang_nhap bigint NOT NULL,
    ma_tai_khoan bigint NOT NULL,
    nen_tang character varying(10),
    ten_thiet_bi character varying(150),
    dia_chi_ip_cuoi inet,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_hoat_dong_cuoi timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_het_han timestamp with time zone NOT NULL,
    thoi_diem_thu_hoi timestamp with time zone,
    ly_do_thu_hoi text,
    ma_nguoi_thu_hoi bigint,
    CONSTRAINT ck_phien_dang_nhap_het_han CHECK ((thoi_diem_het_han > thoi_diem_tao)),
    CONSTRAINT ck_phien_dang_nhap_hoat_dong CHECK ((thoi_diem_hoat_dong_cuoi >= thoi_diem_tao)),
    CONSTRAINT ck_phien_dang_nhap_ly_do CHECK ((ly_do_thu_hoi = ANY (ARRAY['DANG_XUAT'::text, 'MAT_THIET_BI'::text, 'TAI_SU_DUNG'::text, 'DOI_MAT_KHAU'::text, 'KHOA_TAI_KHOAN'::text, 'QUAN_TRI'::text]))),
    CONSTRAINT ck_phien_dang_nhap_nen_tang CHECK (((nen_tang)::text = ANY ((ARRAY['ANDROID'::character varying, 'IOS'::character varying, 'WEB'::character varying])::text[]))),
    CONSTRAINT ck_phien_dang_nhap_thiet_bi CHECK ((btrim((ten_thiet_bi)::text) <> ''::text)),
    CONSTRAINT ck_phien_dang_nhap_thu_hoi CHECK ((((thoi_diem_thu_hoi IS NULL) AND (ly_do_thu_hoi IS NULL) AND (ma_nguoi_thu_hoi IS NULL)) OR ((thoi_diem_thu_hoi IS NOT NULL) AND (thoi_diem_thu_hoi >= thoi_diem_tao) AND (ly_do_thu_hoi IS NOT NULL))))
);


--
-- Name: phiendangnhap_ma_phien_dang_nhap_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.phiendangnhap ALTER COLUMN ma_phien_dang_nhap ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.phiendangnhap_ma_phien_dang_nhap_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: phienkham; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phienkham (
    ma_phien_kham bigint NOT NULL,
    ma_ho_so bigint NOT NULL,
    ma_bac_si bigint NOT NULL,
    ma_phong_kham bigint,
    loai_benh_an text NOT NULL,
    ma_subtype_cap bigint GENERATED ALWAYS AS (
CASE
    WHEN (loai_benh_an = 'CAP'::text) THEN ma_phien_kham
    ELSE NULL::bigint
END) STORED,
    ma_subtype_man bigint GENERATED ALWAYS AS (
CASE
    WHEN (loai_benh_an = 'MAN'::text) THEN ma_phien_kham
    ELSE NULL::bigint
END) STORED,
    ngay_kham date NOT NULL,
    lan_kham_thu integer NOT NULL,
    loai_phien_kham text,
    luu_huyet_thanh boolean,
    sot boolean,
    sot_nhiet_do_c numeric(4,1),
    ngay_hen_tai_kham date,
    tom_tat_buoi_kham text,
    huong_xu_tri_lan_sau text,
    dan_do text,
    ma_mau bigint,
    CONSTRAINT ck_phien_mau CHECK (((loai_benh_an = 'TUY_CHINH'::text) = (ma_mau IS NOT NULL))),
    CONSTRAINT ck_phienkham_lan_kham CHECK ((lan_kham_thu > 0)),
    CONSTRAINT ck_phienkham_loai CHECK ((loai_benh_an = ANY (ARRAY['CAP'::text, 'MAN'::text, 'TUY_CHINH'::text]))),
    CONSTRAINT ck_phienkham_ngay_hen CHECK ((ngay_hen_tai_kham >= ngay_kham)),
    CONSTRAINT ck_phienkham_nhiet_do CHECK (((sot_nhiet_do_c > (0)::numeric) AND (sot_nhiet_do_c < 'Infinity'::numeric)))
);


--
-- Name: phienkham_ma_phien_kham_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.phienkham ALTER COLUMN ma_phien_kham ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.phienkham_ma_phien_kham_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: phienkhamcap; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phienkhamcap (
    ma_phien_kham bigint NOT NULL,
    loai_benh_an text GENERATED ALWAYS AS ('CAP'::text) STORED,
    trieu_chung_da text,
    trieu_chung_ho_hap text,
    so_voi_thuong_ngay_ho_hap text,
    trieu_chung_tuan_hoan text,
    so_voi_thuong_ngay_tuan_hoan text,
    trieu_chung_tieu_hoa text,
    so_voi_thuong_ngay_tieu_hoa text,
    co_san_phu boolean,
    co_anh_san_phu boolean,
    so_lan_non integer,
    CONSTRAINT ck_phienkhamcap_so_lan_non CHECK ((so_lan_non >= 0))
);


--
-- Name: phienkhamman; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phienkhamman (
    ma_phien_kham bigint NOT NULL,
    loai_benh_an text GENERATED ALWAYS AS ('MAN'::text) STORED,
    hien_tai_co_san_phu boolean,
    uu_the_ngau_nhien boolean,
    vi_tri_san_phu text,
    yeu_to_lam_nang_sa_phu text,
    hoan_canh_xuat_hien_san_phu text,
    trong_dot_co_phu_mach boolean,
    hien_tai_co_phu_mach boolean,
    so_lan_phu_mach_dot_nay integer,
    hoan_canh_xuat_hien_phu_mach text,
    so_lan_phu_mach_nang_phai_nhap_vien integer,
    thoi_gian_ton_tai_phu_mach_co_dung_thuoc text,
    thoi_gian_ton_tai_phu_mach_khong_dung_thuoc text,
    diem_aas7 smallint,
    ben_phu_mach text,
    thoi_gian_ngau_nhien_tuan numeric(12,2),
    uu_the_kich_thich boolean,
    thoi_gian_kich_thich_tuan numeric(12,2),
    uu_the_tuong_duong boolean,
    uu_the_khong_ro boolean,
    thu_tu_xuat_hien_so_voi_san_phu text,
    phu_mach_1_tuan_gan_day boolean,
    chan_doan_tai_kham text,
    khoang_cach_xuat_hien text,
    phu_mi_mat boolean,
    phu_luoi boolean,
    phu_moi boolean,
    phu_vung_mat_khac boolean,
    phu_thanh_quan boolean,
    phu_ban_chan boolean,
    phu_sinh_duc boolean,
    phu_vi_tri_khac boolean,
    phu_vi_tri_khac_ghi_ro text,
    phu_ban_tay boolean,
    CONSTRAINT ck_detail_phu_vi_tri_khac CHECK ((((phu_vi_tri_khac IS TRUE) AND (phu_vi_tri_khac_ghi_ro IS NOT NULL) AND (btrim(phu_vi_tri_khac_ghi_ro) <> ''::text)) OR ((NOT (phu_vi_tri_khac IS TRUE)) AND (phu_vi_tri_khac_ghi_ro IS NULL)))),
    CONSTRAINT ck_phienkhamman_aas7 CHECK (((diem_aas7 >= 0) AND (diem_aas7 <= 105))),
    CONSTRAINT ck_phienkhamman_so_lan_nhap_vien CHECK ((so_lan_phu_mach_nang_phai_nhap_vien >= 0)),
    CONSTRAINT ck_phienkhamman_so_lan_phu CHECK ((so_lan_phu_mach_dot_nay >= 0)),
    CONSTRAINT ck_phienkhamman_tuan_kich_thich CHECK (((thoi_gian_kich_thich_tuan >= (0)::numeric) AND (thoi_gian_kich_thich_tuan < 'Infinity'::numeric))),
    CONSTRAINT ck_phienkhamman_tuan_ngau_nhien CHECK (((thoi_gian_ngau_nhien_tuan >= (0)::numeric) AND (thoi_gian_ngau_nhien_tuan < 'Infinity'::numeric)))
);


--
-- Name: phiennghiemphapkichthich; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phiennghiemphapkichthich (
    ma_phien_nghiem_phap bigint NOT NULL,
    ma_phien_kham bigint NOT NULL,
    ngung_khang_histamine boolean,
    thoi_gian_ngung_histamine numeric(8,2),
    ngung_corticoid boolean,
    thoi_gian_ngung_corticoid numeric(8,2),
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_phien_np_corticoid CHECK (((thoi_gian_ngung_corticoid IS NULL) OR (ngung_corticoid IS TRUE))),
    CONSTRAINT ck_phien_np_corticoid_val CHECK (((thoi_gian_ngung_corticoid >= (0)::numeric) AND (thoi_gian_ngung_corticoid < 'Infinity'::numeric))),
    CONSTRAINT ck_phien_np_histamine CHECK (((thoi_gian_ngung_histamine IS NULL) OR (ngung_khang_histamine IS TRUE))),
    CONSTRAINT ck_phien_np_histamine_val CHECK (((thoi_gian_ngung_histamine >= (0)::numeric) AND (thoi_gian_ngung_histamine < 'Infinity'::numeric)))
);


--
-- Name: phiennghiemphapkichthich_ma_phien_nghiem_phap_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.phiennghiemphapkichthich ALTER COLUMN ma_phien_nghiem_phap ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.phiennghiemphapkichthich_ma_phien_nghiem_phap_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: phieuphanloai; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phieuphanloai (
    ma_phieu bigint NOT NULL,
    loai_mau character varying(30) GENERATED ALWAYS AS ('PHAN_LOAI'::character varying(30)) STORED,
    ket_qua_goi_y character varying(3) NOT NULL,
    phien_ban_quy_tac character varying(30) NOT NULL,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ma_nguoi_xac_nhan bigint,
    thoi_diem_xac_nhan timestamp with time zone,
    CONSTRAINT ck_phieu_phan_loai_ket_qua CHECK (((ket_qua_goi_y)::text = ANY ((ARRAY['CAP'::character varying, 'MAN'::character varying])::text[]))),
    CONSTRAINT ck_phieu_phan_loai_quy_tac CHECK ((btrim((phien_ban_quy_tac)::text) <> ''::text)),
    CONSTRAINT ck_phieu_phan_loai_xac_nhan CHECK ((((ma_nguoi_xac_nhan IS NULL) AND (thoi_diem_xac_nhan IS NULL)) OR ((ma_nguoi_xac_nhan IS NOT NULL) AND (thoi_diem_xac_nhan >= thoi_diem_tao))))
);


--
-- Name: phieutraloi; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phieutraloi (
    ma_phieu bigint NOT NULL,
    ma_mau bigint NOT NULL,
    loai_mau character varying(30) NOT NULL,
    ma_benh_nhan bigint,
    ma_ho_so bigint,
    ma_nguoi_tra_loi bigint,
    trang_thai character varying(20) DEFAULT 'DANG_TRA_LOI'::character varying NOT NULL,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_nop timestamp with time zone,
    ma_subtype_phan_loai bigint GENERATED ALWAYS AS (
CASE
    WHEN (((loai_mau)::text = 'PHAN_LOAI'::text) AND ((trang_thai)::text = 'DA_NOP'::text)) THEN ma_phieu
    ELSE NULL::bigint
END) STORED,
    ma_phien_kham bigint,
    CONSTRAINT ck_phieu_tra_loi_ho_so CHECK (((ma_ho_so IS NULL) OR (ma_benh_nhan IS NOT NULL))),
    CONSTRAINT ck_phieu_tra_loi_nop CHECK (((((trang_thai)::text = 'DANG_TRA_LOI'::text) AND (thoi_diem_nop IS NULL)) OR (((trang_thai)::text = 'DA_NOP'::text) AND (thoi_diem_nop >= thoi_diem_tao)))),
    CONSTRAINT ck_phieu_tra_loi_trang_thai CHECK (((trang_thai)::text = ANY ((ARRAY['DANG_TRA_LOI'::character varying, 'DA_NOP'::character varying])::text[]))),
    CONSTRAINT ck_tra_loi_phien CHECK (
CASE
    WHEN ((loai_mau)::text = 'BENH_AN'::text) THEN ((ma_phien_kham IS NOT NULL) AND (ma_ho_so IS NOT NULL))
    ELSE (ma_phien_kham IS NULL)
END)
);


--
-- Name: phieutraloi_ma_phieu_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.phieutraloi ALTER COLUMN ma_phieu ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.phieutraloi_ma_phieu_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: phongkham; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phongkham (
    ma_phong_kham bigint NOT NULL,
    ten_phong_kham character varying(150) NOT NULL,
    ma_chi_nhanh bigint NOT NULL,
    ma_khoa_phong bigint,
    CONSTRAINT phongkham_ten_phong_kham_check CHECK ((btrim((ten_phong_kham)::text) <> ''::text))
);


--
-- Name: phongkham_ma_phong_kham_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.phongkham ALTER COLUMN ma_phong_kham ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.phongkham_ma_phong_kham_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: quyenhan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quyenhan (
    ma_quyen_han bigint NOT NULL,
    ten_quyen_han character varying(100) NOT NULL,
    nhom_quyen character varying(100),
    mo_ta text,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_quyen_han_nhom CHECK ((btrim((nhom_quyen)::text) <> ''::text)),
    CONSTRAINT ck_quyen_han_ten CHECK ((btrim((ten_quyen_han)::text) <> ''::text)),
    CONSTRAINT ck_quyen_han_thoi_gian CHECK ((thoi_diem_cap_nhat >= thoi_diem_tao))
);


--
-- Name: quyenhan_ma_quyen_han_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.quyenhan ALTER COLUMN ma_quyen_han ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.quyenhan_ma_quyen_han_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: refreshtoken; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refreshtoken (
    ma_refresh_token bigint NOT NULL,
    ma_phien_dang_nhap bigint NOT NULL,
    ma_token_truoc bigint,
    token_hash bytea NOT NULL,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_het_han timestamp with time zone NOT NULL,
    thoi_diem_da_su_dung timestamp with time zone,
    CONSTRAINT ck_refresh_token_da_su_dung CHECK ((thoi_diem_da_su_dung >= thoi_diem_tao)),
    CONSTRAINT ck_refresh_token_hash_sha256 CHECK ((octet_length(token_hash) = 32)),
    CONSTRAINT ck_refresh_token_het_han CHECK ((thoi_diem_het_han > thoi_diem_tao)),
    CONSTRAINT ck_refresh_token_khac_truoc CHECK ((ma_token_truoc <> ma_refresh_token))
);


--
-- Name: refreshtoken_ma_refresh_token_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.refreshtoken ALTER COLUMN ma_refresh_token ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.refreshtoken_ma_refresh_token_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: sanglocbaodongdo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sanglocbaodongdo (
    ma_luot_sang_loc bigint NOT NULL,
    ma_phien_ung_dung uuid DEFAULT gen_random_uuid() NOT NULL,
    ma_benh_nhan bigint,
    phien_ban_bo_cau_hoi character varying(30) DEFAULT 'APP_GD1_V1'::character varying NOT NULL,
    co_kho_tho_kho_khe_nghen_hong boolean NOT NULL,
    co_chong_mat_tuc_nguc_sap_ngat boolean NOT NULL,
    co_sung_moi_luoi_co_hong boolean NOT NULL,
    co_dau_bung_non_lien_tuc boolean NOT NULL,
    co_nguy_co_phan_ve boolean GENERATED ALWAYS AS ((co_kho_tho_kho_khe_nghen_hong OR co_chong_mat_tuc_nguc_sap_ngat OR co_sung_moi_luoi_co_hong OR co_dau_bung_non_lien_tuc)) STORED,
    ket_qua_dieu_huong character varying(30) GENERATED ALWAYS AS (
CASE
    WHEN (co_kho_tho_kho_khe_nghen_hong OR co_chong_mat_tuc_nguc_sap_ngat OR co_sung_moi_luoi_co_hong OR co_dau_bung_non_lien_tuc) THEN 'NGUY_CO_PHAN_VE'::text
    ELSE 'CHUYEN_BUOC_1'::text
END) STORED,
    xac_nhan_muon_goi_cap_cuu boolean,
    da_nhan_nut_goi_cap_cuu boolean DEFAULT false NOT NULL,
    so_dien_thoai_cap_cuu character varying(20),
    thoi_diem_nhan_nut_goi timestamp with time zone,
    thoi_diem_bat_dau timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_hoan_tat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_sanglocbaodongdo_goi_cap_cuu CHECK (((da_nhan_nut_goi_cap_cuu AND co_nguy_co_phan_ve AND (xac_nhan_muon_goi_cap_cuu IS TRUE) AND (thoi_diem_nhan_nut_goi IS NOT NULL) AND (so_dien_thoai_cap_cuu IS NOT NULL) AND (btrim((so_dien_thoai_cap_cuu)::text) <> ''::text)) OR ((NOT da_nhan_nut_goi_cap_cuu) AND (thoi_diem_nhan_nut_goi IS NULL) AND (so_dien_thoai_cap_cuu IS NULL)))),
    CONSTRAINT ck_sanglocbaodongdo_phien_ban CHECK ((btrim((phien_ban_bo_cau_hoi)::text) <> ''::text)),
    CONSTRAINT ck_sanglocbaodongdo_thoi_gian CHECK ((thoi_diem_hoan_tat >= thoi_diem_bat_dau)),
    CONSTRAINT ck_sanglocbaodongdo_xac_nhan CHECK (((co_nguy_co_phan_ve AND (xac_nhan_muon_goi_cap_cuu IS NOT NULL)) OR ((NOT co_nguy_co_phan_ve) AND (xac_nhan_muon_goi_cap_cuu IS NULL))))
);


--
-- Name: sanglocbaodongdo_ma_luot_sang_loc_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.sanglocbaodongdo ALTER COLUMN ma_luot_sang_loc ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.sanglocbaodongdo_ma_luot_sang_loc_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: taikhoan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.taikhoan (
    ma_tai_khoan bigint NOT NULL,
    ma_nguoi bigint NOT NULL,
    ma_vai_tro bigint NOT NULL,
    ten_dang_nhap character varying(100) NOT NULL,
    mat_khau_ma_hoa text NOT NULL,
    trang_thai_hoat_dong boolean DEFAULT true NOT NULL,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_tai_khoan_mat_khau CHECK ((btrim(mat_khau_ma_hoa) <> ''::text)),
    CONSTRAINT ck_tai_khoan_ten CHECK (((btrim((ten_dang_nhap)::text) <> ''::text) AND ((ten_dang_nhap)::text = btrim((ten_dang_nhap)::text)))),
    CONSTRAINT ck_tai_khoan_thoi_gian CHECK ((thoi_diem_cap_nhat >= thoi_diem_tao))
);


--
-- Name: taikhoan_ma_tai_khoan_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.taikhoan ALTER COLUMN ma_tai_khoan ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.taikhoan_ma_tai_khoan_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tepdinhkem; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tepdinhkem (
    ma_tep_dinh_kem bigint NOT NULL,
    ma_ho_so bigint NOT NULL,
    ma_tai_khoan bigint,
    ten_tep_goc character varying(255) NOT NULL,
    duong_dan_luu_tru character varying(500) NOT NULL,
    duong_dan_url character varying(500),
    dinh_dang_tep character varying(50),
    loai_phuong_tien character varying(50),
    dung_luong_byte bigint,
    phan_loai_muc_dich character varying(100),
    mo_ta_tep text,
    diem_do_mo numeric(6,2),
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_tep_dung_luong CHECK ((dung_luong_byte > 0)),
    CONSTRAINT ck_tep_duong_dan CHECK ((btrim((duong_dan_luu_tru)::text) <> ''::text)),
    CONSTRAINT ck_tep_ten_goc CHECK ((btrim((ten_tep_goc)::text) <> ''::text))
);


--
-- Name: tepdinhkem_ma_tep_dinh_kem_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tepdinhkem ALTER COLUMN ma_tep_dinh_kem ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tepdinhkem_ma_tep_dinh_kem_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: thietbinhanthongbao; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.thietbinhanthongbao (
    ma_thiet_bi bigint NOT NULL,
    ma_tai_khoan bigint NOT NULL,
    ma_phien_dang_nhap bigint,
    ma_ung_dung character varying(50) NOT NULL,
    nha_cung_cap character varying(10) NOT NULL,
    nen_tang character varying(10),
    token text NOT NULL,
    du_lieu_bo_sung jsonb,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_vo_hieu timestamp with time zone,
    ly_do_vo_hieu text,
    CONSTRAINT ck_tbntb_cap_nhat CHECK ((thoi_diem_cap_nhat >= thoi_diem_tao)),
    CONSTRAINT ck_tbntb_du_lieu CHECK ((jsonb_typeof(du_lieu_bo_sung) = 'object'::text)),
    CONSTRAINT ck_tbntb_ly_do CHECK ((ly_do_vo_hieu = ANY (ARRAY['DANG_XUAT'::text, 'THU_HOI_PHIEN'::text, 'KHOA_TAI_KHOAN'::text, 'TOKEN_HET_HIEU_LUC'::text, 'CHUYEN_TAI_KHOAN'::text, 'NGUOI_DUNG_TAT'::text]))),
    CONSTRAINT ck_tbntb_nen_tang CHECK (((nen_tang)::text = ANY ((ARRAY['ANDROID'::character varying, 'IOS'::character varying, 'WEB'::character varying])::text[]))),
    CONSTRAINT ck_tbntb_nha_cung_cap CHECK (((nha_cung_cap)::text = ANY ((ARRAY['FCM'::character varying, 'APNS'::character varying, 'WEB_PUSH'::character varying])::text[]))),
    CONSTRAINT ck_tbntb_token CHECK (((btrim(token) <> ''::text) AND (length(token) <= 1024))),
    CONSTRAINT ck_tbntb_ung_dung CHECK (((ma_ung_dung)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_tbntb_vo_hieu CHECK ((((thoi_diem_vo_hieu IS NULL) AND (ly_do_vo_hieu IS NULL)) OR ((thoi_diem_vo_hieu IS NOT NULL) AND (ly_do_vo_hieu IS NOT NULL) AND (thoi_diem_vo_hieu >= thoi_diem_tao))))
);


--
-- Name: thietbinhanthongbao_ma_thiet_bi_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.thietbinhanthongbao ALTER COLUMN ma_thiet_bi ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.thietbinhanthongbao_ma_thiet_bi_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: thongbao; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.thongbao (
    ma_thong_bao bigint NOT NULL,
    ma_tai_khoan bigint NOT NULL,
    ma_loai_thong_bao character varying(30) NOT NULL,
    ma_ung_dung character varying(50),
    tieu_de character varying(200) NOT NULL,
    noi_dung text,
    du_lieu jsonb,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_doc timestamp with time zone,
    thoi_diem_xoa timestamp with time zone,
    CONSTRAINT ck_thong_bao_doc CHECK ((thoi_diem_doc >= thoi_diem_tao)),
    CONSTRAINT ck_thong_bao_du_lieu CHECK ((jsonb_typeof(du_lieu) = 'object'::text)),
    CONSTRAINT ck_thong_bao_tieu_de CHECK ((btrim((tieu_de)::text) <> ''::text)),
    CONSTRAINT ck_thong_bao_ung_dung CHECK (((ma_ung_dung)::text ~ '^[A-Z0-9_]+$'::text)),
    CONSTRAINT ck_thong_bao_xoa CHECK ((thoi_diem_xoa >= thoi_diem_tao))
);


--
-- Name: thongbao_ma_thong_bao_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.thongbao ALTER COLUMN ma_thong_bao ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.thongbao_ma_thong_bao_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: thuoc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.thuoc (
    ma_thuoc character varying(50) NOT NULL,
    ten_thuoc character varying(255) NOT NULL,
    hoat_chat character varying(255),
    nhom_dieu_tri character varying(100),
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_thuoc_nhom_dieu_tri CHECK (((nhom_dieu_tri IS NULL) OR ((nhom_dieu_tri)::text = ANY ((ARRAY['Khang histamine H1 TH2'::character varying, 'Sinh hoc/dich'::character varying, 'Uc che mien dich'::character varying, 'Corticosteroid toan than'::character varying, 'Khac'::character varying])::text[])))),
    CONSTRAINT ck_thuoc_ten CHECK ((btrim((ten_thuoc)::text) <> ''::text))
);


--
-- Name: tiensubanthan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tiensubanthan (
    ma_tien_su_ban_than bigint NOT NULL,
    ma_ho_so bigint NOT NULL,
    tien_su_co_dia boolean,
    tien_su_co_dia_ghi_ro text,
    tien_su_tuyen_giap boolean,
    tien_su_tuyen_giap_ghi_ro text,
    tien_su_tu_mien boolean,
    tien_su_tu_mien_ghi_ro text,
    tien_su_di_ung boolean,
    tien_su_di_ung_ghi_ro text,
    tien_su_phan_ve boolean,
    tien_su_phan_ve_ghi_ro text,
    tien_su_viem_nhiem_man boolean,
    tien_su_viem_nhiem_man_ghi_ro text,
    tien_su_benh_khac boolean,
    tien_su_benh_khac_ghi_ro text,
    CONSTRAINT ck_detail_tien_su_benh_khac CHECK ((((tien_su_benh_khac IS TRUE) AND (tien_su_benh_khac_ghi_ro IS NOT NULL) AND (btrim(tien_su_benh_khac_ghi_ro) <> ''::text)) OR ((NOT (tien_su_benh_khac IS TRUE)) AND (tien_su_benh_khac_ghi_ro IS NULL)))),
    CONSTRAINT ck_detail_tien_su_co_dia CHECK ((((tien_su_co_dia IS TRUE) AND (tien_su_co_dia_ghi_ro IS NOT NULL) AND (btrim(tien_su_co_dia_ghi_ro) <> ''::text)) OR ((NOT (tien_su_co_dia IS TRUE)) AND (tien_su_co_dia_ghi_ro IS NULL)))),
    CONSTRAINT ck_detail_tien_su_di_ung CHECK ((((tien_su_di_ung IS TRUE) AND (tien_su_di_ung_ghi_ro IS NOT NULL) AND (btrim(tien_su_di_ung_ghi_ro) <> ''::text)) OR ((NOT (tien_su_di_ung IS TRUE)) AND (tien_su_di_ung_ghi_ro IS NULL)))),
    CONSTRAINT ck_detail_tien_su_phan_ve CHECK ((((tien_su_phan_ve IS TRUE) AND (tien_su_phan_ve_ghi_ro IS NOT NULL) AND (btrim(tien_su_phan_ve_ghi_ro) <> ''::text)) OR ((NOT (tien_su_phan_ve IS TRUE)) AND (tien_su_phan_ve_ghi_ro IS NULL)))),
    CONSTRAINT ck_detail_tien_su_tu_mien CHECK ((((tien_su_tu_mien IS TRUE) AND (tien_su_tu_mien_ghi_ro IS NOT NULL) AND (btrim(tien_su_tu_mien_ghi_ro) <> ''::text)) OR ((NOT (tien_su_tu_mien IS TRUE)) AND (tien_su_tu_mien_ghi_ro IS NULL)))),
    CONSTRAINT ck_detail_tien_su_tuyen_giap CHECK ((((tien_su_tuyen_giap IS TRUE) AND (tien_su_tuyen_giap_ghi_ro IS NOT NULL) AND (btrim(tien_su_tuyen_giap_ghi_ro) <> ''::text)) OR ((NOT (tien_su_tuyen_giap IS TRUE)) AND (tien_su_tuyen_giap_ghi_ro IS NULL)))),
    CONSTRAINT ck_detail_tien_su_viem_nhiem_man CHECK ((((tien_su_viem_nhiem_man IS TRUE) AND (tien_su_viem_nhiem_man_ghi_ro IS NOT NULL) AND (btrim(tien_su_viem_nhiem_man_ghi_ro) <> ''::text)) OR ((NOT (tien_su_viem_nhiem_man IS TRUE)) AND (tien_su_viem_nhiem_man_ghi_ro IS NULL)))),
    CONSTRAINT ck_tsbt_benh_khac_ghi_ro CHECK ((btrim(tien_su_benh_khac_ghi_ro) <> ''::text)),
    CONSTRAINT ck_tsbt_co_dia_ghi_ro CHECK ((btrim(tien_su_co_dia_ghi_ro) <> ''::text)),
    CONSTRAINT ck_tsbt_di_ung_ghi_ro CHECK ((btrim(tien_su_di_ung_ghi_ro) <> ''::text)),
    CONSTRAINT ck_tsbt_phan_ve_ghi_ro CHECK ((btrim(tien_su_phan_ve_ghi_ro) <> ''::text)),
    CONSTRAINT ck_tsbt_tu_mien_ghi_ro CHECK ((btrim(tien_su_tu_mien_ghi_ro) <> ''::text)),
    CONSTRAINT ck_tsbt_tuyen_giap_ghi_ro CHECK ((btrim(tien_su_tuyen_giap_ghi_ro) <> ''::text)),
    CONSTRAINT ck_tsbt_viem_nhiem_man_ghi_ro CHECK ((btrim(tien_su_viem_nhiem_man_ghi_ro) <> ''::text))
);


--
-- Name: tiensubanthan_ma_tien_su_ban_than_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tiensubanthan ALTER COLUMN ma_tien_su_ban_than ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tiensubanthan_ma_tien_su_ban_than_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tinhtrangnhiemtrung; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tinhtrangnhiemtrung (
    ma_tinh_trang_nhiem_trung bigint NOT NULL,
    ma_ho_so bigint NOT NULL,
    ho_hap_ho boolean,
    ho_hap_dau_hong boolean,
    ho_hap_hat_hoi boolean,
    ho_hap_so_mui boolean,
    ho_hap_thoi_gian numeric,
    ho_hap_khoang_cach numeric,
    tiet_nieu_tieu_rat boolean,
    tiet_nieu_tieu_buot boolean,
    tiet_nieu_thoi_gian numeric,
    tiet_nieu_khoang_cach numeric,
    da_mun boolean,
    da_nhot boolean,
    da_thoi_gian numeric,
    da_khoang_cach numeric,
    khac_ghi_ro text,
    khac_thoi_gian numeric,
    khac_khoang_cach numeric,
    CONSTRAINT ck_nhiem_trung_da_khoang_cach CHECK (((da_khoang_cach >= (0)::numeric) AND (da_khoang_cach < 'Infinity'::numeric))),
    CONSTRAINT ck_nhiem_trung_da_thoi_gian CHECK (((da_thoi_gian >= (0)::numeric) AND (da_thoi_gian < 'Infinity'::numeric))),
    CONSTRAINT ck_nhiem_trung_ho_hap_khoang_cach CHECK (((ho_hap_khoang_cach >= (0)::numeric) AND (ho_hap_khoang_cach < 'Infinity'::numeric))),
    CONSTRAINT ck_nhiem_trung_ho_hap_thoi_gian CHECK (((ho_hap_thoi_gian >= (0)::numeric) AND (ho_hap_thoi_gian < 'Infinity'::numeric))),
    CONSTRAINT ck_nhiem_trung_khac_ghi_ro CHECK ((btrim(khac_ghi_ro) <> ''::text)),
    CONSTRAINT ck_nhiem_trung_khac_khoang_cach CHECK (((khac_khoang_cach >= (0)::numeric) AND (khac_khoang_cach < 'Infinity'::numeric))),
    CONSTRAINT ck_nhiem_trung_khac_thoi_gian CHECK (((khac_thoi_gian >= (0)::numeric) AND (khac_thoi_gian < 'Infinity'::numeric))),
    CONSTRAINT ck_nhiem_trung_tiet_nieu_khoang_cach CHECK (((tiet_nieu_khoang_cach >= (0)::numeric) AND (tiet_nieu_khoang_cach < 'Infinity'::numeric))),
    CONSTRAINT ck_nhiem_trung_tiet_nieu_thoi_gian CHECK (((tiet_nieu_thoi_gian >= (0)::numeric) AND (tiet_nieu_thoi_gian < 'Infinity'::numeric)))
);


--
-- Name: tinhtrangnhiemtrung_ma_tinh_trang_nhiem_trung_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tinhtrangnhiemtrung ALTER COLUMN ma_tinh_trang_nhiem_trung ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tinhtrangnhiemtrung_ma_tinh_trang_nhiem_trung_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: v_chidinhcanlamsang_tong_quan; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_chidinhcanlamsang_tong_quan AS
SELECT
    NULL::bigint AS ma_chi_dinh,
    NULL::bigint AS ma_phien_kham,
    NULL::bigint AS ma_ho_so,
    NULL::bigint AS ma_benh_nhan,
    NULL::text AS loai_benh_an,
    NULL::bigint AS ma_bac_si,
    NULL::character varying(10) AS muc_do_uu_tien,
    NULL::character varying(20) AS trang_thai,
    NULL::timestamp with time zone AS thoi_diem_chi_dinh,
    NULL::bigint AS so_muc,
    NULL::bigint AS so_muc_co_ket_qua,
    NULL::character varying[] AS cac_muc_dang_cho;


--
-- Name: v_chukytheodoiuas7; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_chukytheodoiuas7 AS
 SELECT ma_chu_ky,
    ma_benh_nhan,
    ngay_bat_dau,
    ngay_ket_thuc,
    trang_thai_chu_ky,
    thoi_diem_tao,
    thoi_diem_cap_nhat,
    ( SELECT (count(*))::smallint AS count
           FROM public.nhatkyuashangngay n
          WHERE ((n.ma_chu_ky = c.ma_chu_ky) AND ((n.trang_thai_ngay)::text = 'HOP_LE'::text))) AS so_ngay_hop_le
   FROM public.chukytheodoiuas7 c;


--
-- Name: v_doi_chieu_phan_loai; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_doi_chieu_phan_loai WITH (security_invoker='true') AS
 SELECT p.ma_phieu,
    p.ma_ho_so,
    p.ma_benh_nhan,
    m.ma_code AS ma_code_mau,
    m.phien_ban AS phien_ban_mau,
    k.phien_ban_quy_tac,
    k.ket_qua_goi_y,
    h.loai_benh_an AS ket_qua_bac_si_chot,
    ((k.ket_qua_goi_y)::text = h.loai_benh_an) AS khop,
    k.ma_nguoi_xac_nhan,
    k.thoi_diem_xac_nhan
   FROM (((public.phieuphanloai k
     JOIN public.phieutraloi p ON ((p.ma_phieu = k.ma_phieu)))
     JOIN public.maubieu m ON ((m.ma_mau = p.ma_mau)))
     JOIN public.hosobenhan h ON ((h.ma_ho_so = p.ma_ho_so)))
  WHERE (k.ma_nguoi_xac_nhan IS NOT NULL);


--
-- Name: v_hosobenhan_hieu_luc; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_hosobenhan_hieu_luc WITH (security_invoker='true') AS
 SELECT ma_ho_so,
    ma_benh_nhan,
    loai_benh_an,
    ma_subtype_cap,
    ma_subtype_man,
    thoi_diem_kham_lan_dau,
    ngay_bat_dau_dieu_tri_ngoai_tru,
    ngay_ket_thuc_dieu_tri_ngoai_tru,
    chan_doan_tuyen_truoc,
    chan_doan_ban_dau_phong_kham,
    ket_qua_dieu_tri_bao_hiem,
    thoi_gian_khoi_phat_tuan,
    trang_thai,
    tien_su_gia_dinh,
    tien_su_gia_dinh_ghi_ro,
    da_dieu_tri_truoc_kham,
    thoi_diem_huy,
    ma_nguoi_huy,
    ly_do_huy
   FROM public.hosobenhan
  WHERE (trang_thai <> 'cancelled'::text);


--
-- Name: v_phiendangnhap_hieu_luc; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_phiendangnhap_hieu_luc WITH (security_invoker='true') AS
 SELECT ma_phien_dang_nhap,
    ma_tai_khoan,
    nen_tang,
    ten_thiet_bi,
    thoi_diem_tao,
    thoi_diem_hoat_dong_cuoi,
    dia_chi_ip_cuoi,
    thoi_diem_het_han
   FROM public.phiendangnhap p
  WHERE ((thoi_diem_thu_hoi IS NULL) AND (thoi_diem_het_han > clock_timestamp()) AND (EXISTS ( SELECT 1
           FROM public.refreshtoken r
          WHERE ((r.ma_phien_dang_nhap = p.ma_phien_dang_nhap) AND (r.thoi_diem_da_su_dung IS NULL) AND (r.thoi_diem_het_han > clock_timestamp())))));


--
-- Name: v_thietbinhanthongbao_hieu_luc; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_thietbinhanthongbao_hieu_luc WITH (security_invoker='true') AS
 SELECT d.ma_thiet_bi,
    d.ma_tai_khoan,
    d.ma_ung_dung,
    d.nha_cung_cap,
    d.nen_tang,
    d.token,
    d.du_lieu_bo_sung,
    d.ma_phien_dang_nhap
   FROM ((public.thietbinhanthongbao d
     JOIN public.taikhoan t ON ((t.ma_tai_khoan = d.ma_tai_khoan)))
     LEFT JOIN public.phiendangnhap p ON ((p.ma_phien_dang_nhap = d.ma_phien_dang_nhap)))
  WHERE ((d.thoi_diem_vo_hieu IS NULL) AND t.trang_thai_hoat_dong AND ((d.ma_phien_dang_nhap IS NULL) OR ((p.thoi_diem_thu_hoi IS NULL) AND (p.thoi_diem_het_han > clock_timestamp()))));


--
-- Name: vaitro; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vaitro (
    ma_vai_tro bigint NOT NULL,
    ten_vai_tro character varying(50) NOT NULL,
    ten_hien_thi character varying(100) NOT NULL,
    mo_ta_vai_tro text,
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_han_refresh_token interval DEFAULT '30 days'::interval NOT NULL,
    han_tuyet_doi_phien interval DEFAULT '90 days'::interval NOT NULL,
    CONSTRAINT ck_vai_tro_hien_thi CHECK ((btrim((ten_hien_thi)::text) <> ''::text)),
    CONSTRAINT ck_vai_tro_ten CHECK ((btrim((ten_vai_tro)::text) <> ''::text)),
    CONSTRAINT ck_vai_tro_thoi_gian CHECK ((thoi_diem_cap_nhat >= thoi_diem_tao)),
    CONSTRAINT ck_vai_tro_thoi_han_phien CHECK (((thoi_han_refresh_token > '00:00:00'::interval) AND (thoi_han_refresh_token <= han_tuyet_doi_phien)))
);


--
-- Name: vaitro_ma_vai_tro_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.vaitro ALTER COLUMN ma_vai_tro ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.vaitro_ma_vai_tro_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: vaitroquyenhan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vaitroquyenhan (
    ma_vai_tro bigint NOT NULL,
    ma_quyen_han bigint NOT NULL,
    thoi_diem_gan timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ma_nguoi_gan bigint
);


--
-- Name: vitritonthuong; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vitritonthuong (
    ma_vi_tri_ton_thuong bigint NOT NULL,
    ma_dot_ton_thuong_da bigint NOT NULL,
    vi_tri_co_the character varying(255),
    thoi_diem_xuat_hien timestamp with time zone,
    ten_thuoc_lien_quan character varying(255),
    thoi_gian_dung_thuoc_truoc_khi_xuat_hien character varying(100),
    hoan_canh_xuat_hien character varying(255),
    hoan_canh_xuat_hien_khac text,
    don_vi_thoi_gian character varying(50),
    thoi_diem_tao timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    thoi_diem_cap_nhat timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_vitritonthuong_hoancanh CHECK ((((NOT ((hoan_canh_xuat_hien)::text IS DISTINCT FROM 'Khac'::text)) AND (hoan_canh_xuat_hien_khac IS NOT NULL) AND (btrim(hoan_canh_xuat_hien_khac) <> ''::text)) OR ((NOT (NOT ((hoan_canh_xuat_hien)::text IS DISTINCT FROM 'Khac'::text))) AND (hoan_canh_xuat_hien_khac IS NULL))))
);


--
-- Name: vitritonthuong_ma_vi_tri_ton_thuong_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.vitritonthuong ALTER COLUMN ma_vi_tri_ton_thuong ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.vitritonthuong_ma_vi_tri_ton_thuong_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: dacdiemsanphu dacdiemsanphu_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dacdiemsanphu
    ADD CONSTRAINT dacdiemsanphu_pkey PRIMARY KEY (ma_dac_diem_san_phu);


--
-- Name: dacdiemsanphu dacdiemsanphu_ten_dac_diem_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dacdiemsanphu
    ADD CONSTRAINT dacdiemsanphu_ten_dac_diem_key UNIQUE (ten_dac_diem);


--
-- Name: phongkham phongkham_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phongkham
    ADD CONSTRAINT phongkham_pkey PRIMARY KEY (ma_phong_kham);


--
-- Name: anhchuptonthuong pk_anhchuptonthuong; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anhchuptonthuong
    ADD CONSTRAINT pk_anhchuptonthuong PRIMARY KEY (ma_anh);


--
-- Name: benhnhan pk_benh_nhan; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhnhan
    ADD CONSTRAINT pk_benh_nhan PRIMARY KEY (ma_benh_nhan);


--
-- Name: benhanmaydaycap pk_benhanmaydaycap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhanmaydaycap
    ADD CONSTRAINT pk_benhanmaydaycap PRIMARY KEY (ma_ho_so);


--
-- Name: benhanmaydayman pk_benhanmaydayman; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhanmaydayman
    ADD CONSTRAINT pk_benhanmaydayman PRIMARY KEY (ma_ho_so);


--
-- Name: benhsucacdotbenhtruoc pk_benhsucacdotbenhtruoc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhsucacdotbenhtruoc
    ADD CONSTRAINT pk_benhsucacdotbenhtruoc PRIMARY KEY (ma_tien_su);


--
-- Name: cauhoi pk_cau_hoi; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT pk_cau_hoi PRIMARY KEY (ma_cau_hoi);


--
-- Name: cautraloi pk_cau_tra_loi; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloi
    ADD CONSTRAINT pk_cau_tra_loi PRIMARY KEY (ma_cau_tra_loi);


--
-- Name: cautraloiluachon pk_cau_tra_loi_lua_chon; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloiluachon
    ADD CONSTRAINT pk_cau_tra_loi_lua_chon PRIMARY KEY (ma_cau_tra_loi, ma_lua_chon);


--
-- Name: chidinhcanlamsang pk_chi_dinh_cls; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chidinhcanlamsang
    ADD CONSTRAINT pk_chi_dinh_cls PRIMARY KEY (ma_chi_dinh);


--
-- Name: chinhanh pk_chi_nhanh; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chinhanh
    ADD CONSTRAINT pk_chi_nhanh PRIMARY KEY (ma_chi_nhanh);


--
-- Name: chitietketquanghiemphap pk_chi_tiet_kqnp; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietketquanghiemphap
    ADD CONSTRAINT pk_chi_tiet_kqnp PRIMARY KEY (ma_chi_tiet_ket_qua_nghiem_phap);


--
-- Name: chidanngungthuoc pk_chidanngungthuoc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chidanngungthuoc
    ADD CONSTRAINT pk_chidanngungthuoc PRIMARY KEY (ma_chi_dan_ngung);


--
-- Name: chitietdonthuoc pk_chitietdonthuoc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietdonthuoc
    ADD CONSTRAINT pk_chitietdonthuoc PRIMARY KEY (ma_chi_tiet_don_thuoc);


--
-- Name: chitiettonthuongcaptinh pk_chitiettonthuongcaptinh; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitiettonthuongcaptinh
    ADD CONSTRAINT pk_chitiettonthuongcaptinh PRIMARY KEY (ma_chi_tiet_ton_thuong_cap_tinh);


--
-- Name: chitiettonthuongsanphu pk_chitiettonthuongsanphu; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitiettonthuongsanphu
    ADD CONSTRAINT pk_chitiettonthuongsanphu PRIMARY KEY (ma_chi_tiet_ton_thuong);


--
-- Name: chukytheodoiuas7 pk_chukytheodoiuas7; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chukytheodoiuas7
    ADD CONSTRAINT pk_chukytheodoiuas7 PRIMARY KEY (ma_chu_ky);


--
-- Name: chitietchidinhcanlamsang pk_ct_chi_dinh_cls; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietchidinhcanlamsang
    ADD CONSTRAINT pk_ct_chi_dinh_cls PRIMARY KEY (ma_chi_tiet);


--
-- Name: danhmuccanlamsang pk_danh_muc_can_lam_sang; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.danhmuccanlamsang
    ADD CONSTRAINT pk_danh_muc_can_lam_sang PRIMARY KEY (ma_can_lam_sang);


--
-- Name: danhmucloaimau pk_danh_muc_loai_mau; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.danhmucloaimau
    ADD CONSTRAINT pk_danh_muc_loai_mau PRIMARY KEY (ma_loai_mau);


--
-- Name: danhmucloaithongbao pk_danh_muc_loai_thong_bao; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.danhmucloaithongbao
    ADD CONSTRAINT pk_danh_muc_loai_thong_bao PRIMARY KEY (ma_loai_thong_bao);


--
-- Name: danhgiamucdohoatdongbenh pk_danhgiamucdohoatdongbenh; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.danhgiamucdohoatdongbenh
    ADD CONSTRAINT pk_danhgiamucdohoatdongbenh PRIMARY KEY (ma_danh_gia_hoat_dong);


--
-- Name: dauhieusinhton pk_dauhieusinhton; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dauhieusinhton
    ADD CONSTRAINT pk_dauhieusinhton PRIMARY KEY (ma_dau_hieu_sinh_ton);


--
-- Name: donthuoc pk_donthuoc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donthuoc
    ADD CONSTRAINT pk_donthuoc PRIMARY KEY (ma_don_thuoc);


--
-- Name: dottonthuongda pk_dottonthuongda; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dottonthuongda
    ADD CONSTRAINT pk_dottonthuongda PRIMARY KEY (ma_dot_ton_thuong_da);


--
-- Name: hoancanhkhoiphatdiung pk_hoancanhkhoiphatdiung; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hoancanhkhoiphatdiung
    ADD CONSTRAINT pk_hoancanhkhoiphatdiung PRIMARY KEY (ma_hoan_canh_khoi_phat);


--
-- Name: hosobenhan pk_hosobenhan; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT pk_hosobenhan PRIMARY KEY (ma_ho_so);


--
-- Name: ketquaproms pk_ketquaproms; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquaproms
    ADD CONSTRAINT pk_ketquaproms PRIMARY KEY (ma_ket_qua_proms);


--
-- Name: khoaphong pk_khoa_phong; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.khoaphong
    ADD CONSTRAINT pk_khoa_phong PRIMARY KEY (ma_khoa_phong);


--
-- Name: ketquacanlamsang pk_kqcls; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsang
    ADD CONSTRAINT pk_kqcls PRIMARY KEY (ma_ket_qua_can_lam_sang);


--
-- Name: ketquacanlamsangcap pk_kqcls_cap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsangcap
    ADD CONSTRAINT pk_kqcls_cap PRIMARY KEY (ma_ket_qua_can_lam_sang);


--
-- Name: ketquacanlamsangman pk_kqcls_man; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsangman
    ADD CONSTRAINT pk_kqcls_man PRIMARY KEY (ma_ket_qua_can_lam_sang);


--
-- Name: loainghiemphap pk_loai_nghiem_phap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loainghiemphap
    ADD CONSTRAINT pk_loai_nghiem_phap PRIMARY KEY (ma_nghiem_phap);


--
-- Name: luachon pk_lua_chon; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.luachon
    ADD CONSTRAINT pk_lua_chon PRIMARY KEY (ma_lua_chon);


--
-- Name: makhoiphuc pk_ma_khoi_phuc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.makhoiphuc
    ADD CONSTRAINT pk_ma_khoi_phuc PRIMARY KEY (ma_khoi_phuc);


--
-- Name: maubieu pk_mau_bieu; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maubieu
    ADD CONSTRAINT pk_mau_bieu PRIMARY KEY (ma_mau);


--
-- Name: nguoi pk_nguoi; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nguoi
    ADD CONSTRAINT pk_nguoi PRIMARY KEY (ma_nguoi);


--
-- Name: nhanvien pk_nhan_vien; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhanvien
    ADD CONSTRAINT pk_nhan_vien PRIMARY KEY (ma_nhan_vien);


--
-- Name: nhatkyaashangngay pk_nhatkyaashangngay; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyaashangngay
    ADD CONSTRAINT pk_nhatkyaashangngay PRIMARY KEY (ma_nhat_ky_aas);


--
-- Name: nhatkyuashangngay pk_nhatkyuashangngay; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyuashangngay
    ADD CONSTRAINT pk_nhatkyuashangngay PRIMARY KEY (ma_nhat_ky_uas);


--
-- Name: phanmau pk_phan_mau; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phanmau
    ADD CONSTRAINT pk_phan_mau PRIMARY KEY (ma_phan);


--
-- Name: phiendangnhap pk_phien_dang_nhap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phiendangnhap
    ADD CONSTRAINT pk_phien_dang_nhap PRIMARY KEY (ma_phien_dang_nhap);


--
-- Name: phiennghiemphapkichthich pk_phien_nghiem_phap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phiennghiemphapkichthich
    ADD CONSTRAINT pk_phien_nghiem_phap PRIMARY KEY (ma_phien_nghiem_phap);


--
-- Name: phienkham pk_phienkham; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT pk_phienkham PRIMARY KEY (ma_phien_kham);


--
-- Name: phienkhamcap pk_phienkhamcap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkhamcap
    ADD CONSTRAINT pk_phienkhamcap PRIMARY KEY (ma_phien_kham);


--
-- Name: phienkhamman pk_phienkhamman; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkhamman
    ADD CONSTRAINT pk_phienkhamman PRIMARY KEY (ma_phien_kham);


--
-- Name: phieuphanloai pk_phieu_phan_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieuphanloai
    ADD CONSTRAINT pk_phieu_phan_loai PRIMARY KEY (ma_phieu);


--
-- Name: phieutraloi pk_phieu_tra_loi; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT pk_phieu_tra_loi PRIMARY KEY (ma_phieu);


--
-- Name: quyenhan pk_quyen_han; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quyenhan
    ADD CONSTRAINT pk_quyen_han PRIMARY KEY (ma_quyen_han);


--
-- Name: refreshtoken pk_refresh_token; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refreshtoken
    ADD CONSTRAINT pk_refresh_token PRIMARY KEY (ma_refresh_token);


--
-- Name: sanglocbaodongdo pk_sanglocbaodongdo; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sanglocbaodongdo
    ADD CONSTRAINT pk_sanglocbaodongdo PRIMARY KEY (ma_luot_sang_loc);


--
-- Name: taikhoan pk_tai_khoan; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taikhoan
    ADD CONSTRAINT pk_tai_khoan PRIMARY KEY (ma_tai_khoan);


--
-- Name: tepdinhkem pk_tepdinhkem; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tepdinhkem
    ADD CONSTRAINT pk_tepdinhkem PRIMARY KEY (ma_tep_dinh_kem);


--
-- Name: thietbinhanthongbao pk_thiet_bi_nhan_thong_bao; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.thietbinhanthongbao
    ADD CONSTRAINT pk_thiet_bi_nhan_thong_bao PRIMARY KEY (ma_thiet_bi);


--
-- Name: thongbao pk_thong_bao; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.thongbao
    ADD CONSTRAINT pk_thong_bao PRIMARY KEY (ma_thong_bao);


--
-- Name: thuoc pk_thuoc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.thuoc
    ADD CONSTRAINT pk_thuoc PRIMARY KEY (ma_thuoc);


--
-- Name: tiensubanthan pk_tiensubanthan; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tiensubanthan
    ADD CONSTRAINT pk_tiensubanthan PRIMARY KEY (ma_tien_su_ban_than);


--
-- Name: tinhtrangnhiemtrung pk_tinhtrangnhiemtrung; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tinhtrangnhiemtrung
    ADD CONSTRAINT pk_tinhtrangnhiemtrung PRIMARY KEY (ma_tinh_trang_nhiem_trung);


--
-- Name: vaitro pk_vai_tro; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vaitro
    ADD CONSTRAINT pk_vai_tro PRIMARY KEY (ma_vai_tro);


--
-- Name: vaitroquyenhan pk_vai_tro_quyen_han; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vaitroquyenhan
    ADD CONSTRAINT pk_vai_tro_quyen_han PRIMARY KEY (ma_vai_tro, ma_quyen_han);


--
-- Name: vitritonthuong pk_vitritonthuong; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vitritonthuong
    ADD CONSTRAINT pk_vitritonthuong PRIMARY KEY (ma_vi_tri_ton_thuong);


--
-- Name: benhnhan uq_benh_nhan_ma_his; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhnhan
    ADD CONSTRAINT uq_benh_nhan_ma_his UNIQUE (ma_his);


--
-- Name: benhsucacdotbenhtruoc uq_benhsucacdotbenhtruoc_hoso; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhsucacdotbenhtruoc
    ADD CONSTRAINT uq_benhsucacdotbenhtruoc_hoso UNIQUE (ma_ho_so);


--
-- Name: cauhoi uq_cau_hoi_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT uq_cau_hoi_code UNIQUE (ma_mau, ma_code);


--
-- Name: cauhoi uq_cau_hoi_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT uq_cau_hoi_loai UNIQUE (ma_cau_hoi, loai_cau_hoi);


--
-- Name: cauhoi uq_cau_hoi_mau; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT uq_cau_hoi_mau UNIQUE (ma_cau_hoi, ma_mau);


--
-- Name: cauhoi uq_cau_hoi_mau_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT uq_cau_hoi_mau_loai UNIQUE (ma_cau_hoi, ma_mau, loai_cau_hoi);


--
-- Name: cauhoi uq_cau_hoi_thu_tu; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT uq_cau_hoi_thu_tu UNIQUE (ma_phan, thu_tu) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: cautraloi uq_cau_tra_loi_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloi
    ADD CONSTRAINT uq_cau_tra_loi_loai UNIQUE (ma_cau_tra_loi, ma_cau_hoi, loai_cau_hoi);


--
-- Name: cautraloi uq_cau_tra_loi_phieu_cau_hoi; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloi
    ADD CONSTRAINT uq_cau_tra_loi_phieu_cau_hoi UNIQUE (ma_phieu, ma_cau_hoi);


--
-- Name: chukytheodoiuas7 uq_chuky_benhnhan_ngay; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chukytheodoiuas7
    ADD CONSTRAINT uq_chuky_benhnhan_ngay UNIQUE (ma_chu_ky, ma_benh_nhan, ngay_bat_dau);


--
-- Name: chitietchidinhcanlamsang uq_ctcdcls_muc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietchidinhcanlamsang
    ADD CONSTRAINT uq_ctcdcls_muc UNIQUE (ma_chi_dinh, ma_can_lam_sang);


--
-- Name: hoancanhkhoiphatdiung uq_hoancanhkhoiphatdiung_hoso; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hoancanhkhoiphatdiung
    ADD CONSTRAINT uq_hoancanhkhoiphatdiung_hoso UNIQUE (ma_ho_so);


--
-- Name: hosobenhan uq_hoso_benhnhan; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT uq_hoso_benhnhan UNIQUE (ma_ho_so, ma_benh_nhan);


--
-- Name: hosobenhan uq_hosobenhan_ma_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT uq_hosobenhan_ma_loai UNIQUE (ma_ho_so, loai_benh_an);


--
-- Name: khoaphong uq_khoa_chi_nhanh; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.khoaphong
    ADD CONSTRAINT uq_khoa_chi_nhanh UNIQUE (ma_khoa_phong, ma_chi_nhanh);


--
-- Name: khoaphong uq_khoa_phong_chi_nhanh_ten; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.khoaphong
    ADD CONSTRAINT uq_khoa_phong_chi_nhanh_ten UNIQUE (ma_chi_nhanh, ten_khoa_phong);


--
-- Name: ketquacanlamsang uq_kqcls_ma_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsang
    ADD CONSTRAINT uq_kqcls_ma_loai UNIQUE (ma_ket_qua_can_lam_sang, loai_ket_qua_can_lam_sang);


--
-- Name: loainghiemphap uq_loai_nghiem_phap_ten; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loainghiemphap
    ADD CONSTRAINT uq_loai_nghiem_phap_ten UNIQUE (ten_nghiem_phap);


--
-- Name: luachon uq_lua_chon_cau_hoi; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.luachon
    ADD CONSTRAINT uq_lua_chon_cau_hoi UNIQUE (ma_lua_chon, ma_cau_hoi);


--
-- Name: luachon uq_lua_chon_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.luachon
    ADD CONSTRAINT uq_lua_chon_code UNIQUE (ma_cau_hoi, ma_code);


--
-- Name: luachon uq_lua_chon_thu_tu; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.luachon
    ADD CONSTRAINT uq_lua_chon_thu_tu UNIQUE (ma_cau_hoi, thu_tu) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: maubieu uq_mau_bieu_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maubieu
    ADD CONSTRAINT uq_mau_bieu_loai UNIQUE (ma_mau, loai_mau);


--
-- Name: maubieu uq_mau_bieu_phien_ban; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maubieu
    ADD CONSTRAINT uq_mau_bieu_phien_ban UNIQUE (ma_code, phien_ban);


--
-- Name: loainghiemphap uq_nghiemphap_phanloai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loainghiemphap
    ADD CONSTRAINT uq_nghiemphap_phanloai UNIQUE (ma_nghiem_phap, la_can_nguyen_khac);


--
-- Name: nhatkyaashangngay uq_nhatkyaas_benhnhan_ngay; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyaashangngay
    ADD CONSTRAINT uq_nhatkyaas_benhnhan_ngay UNIQUE (ma_benh_nhan, ngay_theo_doi);


--
-- Name: nhatkyuashangngay uq_nhatkyuas_benhnhan_ngay; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyuashangngay
    ADD CONSTRAINT uq_nhatkyuas_benhnhan_ngay UNIQUE (ma_benh_nhan, ngay_cham_diem);


--
-- Name: phanmau uq_phan_mau_mau; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phanmau
    ADD CONSTRAINT uq_phan_mau_mau UNIQUE (ma_phan, ma_mau);


--
-- Name: phanmau uq_phan_mau_thu_tu; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phanmau
    ADD CONSTRAINT uq_phan_mau_thu_tu UNIQUE (ma_mau, thu_tu) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: phiendangnhap uq_phien_dang_nhap_tai_khoan; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phiendangnhap
    ADD CONSTRAINT uq_phien_dang_nhap_tai_khoan UNIQUE (ma_phien_dang_nhap, ma_tai_khoan);


--
-- Name: phienkham uq_phien_hoso; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT uq_phien_hoso UNIQUE (ma_phien_kham, ma_ho_so);


--
-- Name: phienkham uq_phien_mau; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT uq_phien_mau UNIQUE (ma_phien_kham, ma_mau);


--
-- Name: phiennghiemphapkichthich uq_phien_nghiem_phap_phien_kham; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phiennghiemphapkichthich
    ADD CONSTRAINT uq_phien_nghiem_phap_phien_kham UNIQUE (ma_phien_kham);


--
-- Name: phienkham uq_phienkham_lan_kham; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT uq_phienkham_lan_kham UNIQUE (ma_ho_so, lan_kham_thu);


--
-- Name: phienkham uq_phienkham_ma_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT uq_phienkham_ma_loai UNIQUE (ma_phien_kham, loai_benh_an);


--
-- Name: phieutraloi uq_phieu_tra_loi_loai; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT uq_phieu_tra_loi_loai UNIQUE (ma_phieu, loai_mau);


--
-- Name: phieutraloi uq_phieu_tra_loi_mau; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT uq_phieu_tra_loi_mau UNIQUE (ma_phieu, ma_mau);


--
-- Name: phongkham uq_phong_khoa; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phongkham
    ADD CONSTRAINT uq_phong_khoa UNIQUE (ma_phong_kham, ma_khoa_phong);


--
-- Name: phongkham uq_phongkham_chi_nhanh_ten; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phongkham
    ADD CONSTRAINT uq_phongkham_chi_nhanh_ten UNIQUE (ma_chi_nhanh, ten_phong_kham);


--
-- Name: quyenhan uq_quyen_han_ten; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quyenhan
    ADD CONSTRAINT uq_quyen_han_ten UNIQUE (ten_quyen_han);


--
-- Name: refreshtoken uq_refresh_token_hash; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refreshtoken
    ADD CONSTRAINT uq_refresh_token_hash UNIQUE (token_hash);


--
-- Name: refreshtoken uq_refresh_token_truoc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refreshtoken
    ADD CONSTRAINT uq_refresh_token_truoc UNIQUE (ma_token_truoc);


--
-- Name: sanglocbaodongdo uq_sanglocbaodongdo_phien; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sanglocbaodongdo
    ADD CONSTRAINT uq_sanglocbaodongdo_phien UNIQUE (ma_phien_ung_dung);


--
-- Name: taikhoan uq_tai_khoan_nguoi; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taikhoan
    ADD CONSTRAINT uq_tai_khoan_nguoi UNIQUE (ma_nguoi);


--
-- Name: tiensubanthan uq_tiensubanthan_hoso; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tiensubanthan
    ADD CONSTRAINT uq_tiensubanthan_hoso UNIQUE (ma_ho_so);


--
-- Name: tinhtrangnhiemtrung uq_tinhtrangnhiemtrung_hoso; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tinhtrangnhiemtrung
    ADD CONSTRAINT uq_tinhtrangnhiemtrung_hoso UNIQUE (ma_ho_so);


--
-- Name: vaitro uq_vai_tro_ten; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vaitro
    ADD CONSTRAINT uq_vai_tro_ten UNIQUE (ten_vai_tro);


--
-- Name: vitritonthuong uq_vitri_dot; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vitritonthuong
    ADD CONSTRAINT uq_vitri_dot UNIQUE (ma_vi_tri_ton_thuong, ma_dot_ton_thuong_da);


--
-- Name: idx_anhchup_dot; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_anhchup_dot ON public.anhchuptonthuong USING btree (ma_dot_ton_thuong_da);


--
-- Name: idx_anhchup_ma_tep; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_anhchup_ma_tep ON public.anhchuptonthuong USING btree (ma_tep_dinh_kem);


--
-- Name: idx_anhchup_vitri; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_anhchup_vitri ON public.anhchuptonthuong USING btree (ma_vi_tri_ton_thuong);


--
-- Name: idx_cau_hoi_cha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cau_hoi_cha ON public.cauhoi USING btree (ma_cau_hoi_cha);


--
-- Name: idx_cau_tra_loi_cau_hoi; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cau_tra_loi_cau_hoi ON public.cautraloi USING btree (ma_cau_hoi);


--
-- Name: idx_cau_tra_loi_lua_chon; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cau_tra_loi_lua_chon ON public.cautraloi USING btree (ma_lua_chon);


--
-- Name: idx_cdcls_bac_si; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cdcls_bac_si ON public.chidinhcanlamsang USING btree (ma_bac_si);


--
-- Name: idx_cdcls_dang_cho; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cdcls_dang_cho ON public.chidinhcanlamsang USING btree (thoi_diem_chi_dinh) WHERE ((trang_thai)::text = ANY ((ARRAY['CHO_KET_QUA'::character varying, 'MOT_PHAN'::character varying])::text[]));


--
-- Name: idx_cdcls_nguoi_huy; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cdcls_nguoi_huy ON public.chidinhcanlamsang USING btree (ma_nguoi_huy);


--
-- Name: idx_cdcls_phien_kham; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cdcls_phien_kham ON public.chidinhcanlamsang USING btree (ma_phien_kham);


--
-- Name: idx_chi_tiet_kqnp_loai; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chi_tiet_kqnp_loai ON public.chitietketquanghiemphap USING btree (loai_nghiem_phap);


--
-- Name: idx_chi_tiet_kqnp_phien; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chi_tiet_kqnp_phien ON public.chitietketquanghiemphap USING btree (ma_phien_nghiem_phap);


--
-- Name: idx_chidanngungthuoc_ma_don_thuoc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chidanngungthuoc_ma_don_thuoc ON public.chidanngungthuoc USING btree (ma_don_thuoc);


--
-- Name: idx_chitietdonthuoc_ma_don_thuoc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chitietdonthuoc_ma_don_thuoc ON public.chitietdonthuoc USING btree (ma_don_thuoc);


--
-- Name: idx_chitietdonthuoc_ma_thuoc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chitietdonthuoc_ma_thuoc ON public.chitietdonthuoc USING btree (ma_thuoc);


--
-- Name: idx_chitiettonthuongsanphu_ma_dac_diem_san_phu; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chitiettonthuongsanphu_ma_dac_diem_san_phu ON public.chitiettonthuongsanphu USING btree (ma_dac_diem_san_phu);


--
-- Name: idx_chukyuas7_benhnhan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chukyuas7_benhnhan ON public.chukytheodoiuas7 USING btree (ma_benh_nhan);


--
-- Name: idx_ctcdcls_danh_muc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ctcdcls_danh_muc ON public.chitietchidinhcanlamsang USING btree (ma_can_lam_sang);


--
-- Name: idx_ctcdcls_ket_qua; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ctcdcls_ket_qua ON public.chitietchidinhcanlamsang USING btree (ma_ket_qua_can_lam_sang);


--
-- Name: idx_ctllc_lua_chon; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ctllc_lua_chon ON public.cautraloiluachon USING btree (ma_lua_chon);


--
-- Name: idx_danhgia_phienkhamman; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_danhgia_phienkhamman ON public.danhgiamucdohoatdongbenh USING btree (ma_phien_kham_man);


--
-- Name: idx_danhgiamucdohoatdongbenh_ma_nguoi_danh_gia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_danhgiamucdohoatdongbenh_ma_nguoi_danh_gia ON public.danhgiamucdohoatdongbenh USING btree (ma_nguoi_danh_gia);


--
-- Name: idx_dhst_bacsi; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dhst_bacsi ON public.dauhieusinhton USING btree (ma_bac_si);


--
-- Name: idx_dhst_phien_thoi_diem; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dhst_phien_thoi_diem ON public.dauhieusinhton USING btree (ma_phien_kham, thoi_diem);


--
-- Name: idx_donthuoc_ma_ho_so; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_donthuoc_ma_ho_so ON public.donthuoc USING btree (ma_ho_so);


--
-- Name: idx_donthuoc_ma_phien_kham; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_donthuoc_ma_phien_kham ON public.donthuoc USING btree (ma_phien_kham);


--
-- Name: idx_dottonthuong_benhnhan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dottonthuong_benhnhan ON public.dottonthuongda USING btree (ma_benh_nhan);


--
-- Name: idx_dottonthuong_hoso_man; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dottonthuong_hoso_man ON public.dottonthuongda USING btree (ma_ho_so_man);


--
-- Name: idx_hosobenhan_benhnhan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_hosobenhan_benhnhan ON public.hosobenhan USING btree (ma_benh_nhan);


--
-- Name: idx_hosobenhan_nguoi_huy; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_hosobenhan_nguoi_huy ON public.hosobenhan USING btree (ma_nguoi_huy);


--
-- Name: idx_hosobenhan_subtype_cap; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_hosobenhan_subtype_cap ON public.hosobenhan USING btree (ma_subtype_cap) WHERE (ma_subtype_cap IS NOT NULL);


--
-- Name: idx_hosobenhan_subtype_man; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_hosobenhan_subtype_man ON public.hosobenhan USING btree (ma_subtype_man) WHERE (ma_subtype_man IS NOT NULL);


--
-- Name: idx_ketquacanlamsang_subtype_cap; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ketquacanlamsang_subtype_cap ON public.ketquacanlamsang USING btree (ma_subtype_cap) WHERE (ma_subtype_cap IS NOT NULL);


--
-- Name: idx_ketquacanlamsang_subtype_man; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ketquacanlamsang_subtype_man ON public.ketquacanlamsang USING btree (ma_subtype_man) WHERE (ma_subtype_man IS NOT NULL);


--
-- Name: idx_ketquaproms_phienkhamman; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ketquaproms_phienkhamman ON public.ketquaproms USING btree (ma_phien_kham_man);


--
-- Name: idx_kqcls_phien_kham; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_kqcls_phien_kham ON public.ketquacanlamsang USING btree (ma_phien_kham);


--
-- Name: idx_ma_khoi_phuc_tai_khoan_thoi_diem; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ma_khoi_phuc_tai_khoan_thoi_diem ON public.makhoiphuc USING btree (ma_tai_khoan, thoi_diem_tao);


--
-- Name: idx_mau_bieu_loai; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mau_bieu_loai ON public.maubieu USING btree (loai_mau);


--
-- Name: idx_mau_bieu_nguoi_tao; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mau_bieu_nguoi_tao ON public.maubieu USING btree (ma_nguoi_tao);


--
-- Name: idx_nhan_vien_chi_nhanh; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nhan_vien_chi_nhanh ON public.nhanvien USING btree (ma_chi_nhanh);


--
-- Name: idx_nhatkyaas_hoso_man; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nhatkyaas_hoso_man ON public.nhatkyaashangngay USING btree (ma_ho_so_man);


--
-- Name: idx_nhatkyuas_chuky; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nhatkyuas_chuky ON public.nhatkyuashangngay USING btree (ma_chu_ky);


--
-- Name: idx_nhatkyuas_hoso_man; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nhatkyuas_hoso_man ON public.nhatkyuashangngay USING btree (ma_ho_so_man);


--
-- Name: idx_nv_khoa_phong; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nv_khoa_phong ON public.nhanvien USING btree (ma_khoa_phong, ma_phong_kham);


--
-- Name: idx_phien_dang_nhap_het_han; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phien_dang_nhap_het_han ON public.phiendangnhap USING btree (thoi_diem_het_han);


--
-- Name: idx_phien_dang_nhap_nguoi_thu_hoi; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phien_dang_nhap_nguoi_thu_hoi ON public.phiendangnhap USING btree (ma_nguoi_thu_hoi);


--
-- Name: idx_phien_dang_nhap_tai_khoan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phien_dang_nhap_tai_khoan ON public.phiendangnhap USING btree (ma_tai_khoan);


--
-- Name: idx_phienkham_bacsi; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phienkham_bacsi ON public.phienkham USING btree (ma_bac_si);


--
-- Name: idx_phienkham_hoso_ngay; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phienkham_hoso_ngay ON public.phienkham USING btree (ma_ho_so, ngay_kham);


--
-- Name: idx_phienkham_phong; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phienkham_phong ON public.phienkham USING btree (ma_phong_kham);


--
-- Name: idx_phienkham_subtype_cap; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phienkham_subtype_cap ON public.phienkham USING btree (ma_subtype_cap) WHERE (ma_subtype_cap IS NOT NULL);


--
-- Name: idx_phienkham_subtype_man; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phienkham_subtype_man ON public.phienkham USING btree (ma_subtype_man) WHERE (ma_subtype_man IS NOT NULL);


--
-- Name: idx_phieu_phan_loai_nguoi_xac_nhan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phieu_phan_loai_nguoi_xac_nhan ON public.phieuphanloai USING btree (ma_nguoi_xac_nhan);


--
-- Name: idx_phieu_tra_loi_benh_nhan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phieu_tra_loi_benh_nhan ON public.phieutraloi USING btree (ma_benh_nhan);


--
-- Name: idx_phieu_tra_loi_ho_so; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phieu_tra_loi_ho_so ON public.phieutraloi USING btree (ma_ho_so);


--
-- Name: idx_phieu_tra_loi_mau; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phieu_tra_loi_mau ON public.phieutraloi USING btree (ma_mau);


--
-- Name: idx_phieu_tra_loi_nguoi_tra_loi; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phieu_tra_loi_nguoi_tra_loi ON public.phieutraloi USING btree (ma_nguoi_tra_loi);


--
-- Name: idx_phieu_tra_loi_subtype_phan_loai; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phieu_tra_loi_subtype_phan_loai ON public.phieutraloi USING btree (ma_subtype_phan_loai) WHERE (ma_subtype_phan_loai IS NOT NULL);


--
-- Name: idx_phong_khoa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phong_khoa ON public.phongkham USING btree (ma_khoa_phong);


--
-- Name: idx_refresh_token_phien; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_refresh_token_phien ON public.refreshtoken USING btree (ma_phien_dang_nhap);


--
-- Name: idx_san_phu_phien; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_san_phu_phien ON public.chitiettonthuongsanphu USING btree (ma_phien_kham);


--
-- Name: idx_sanglocbaodongdo_benhnhan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sanglocbaodongdo_benhnhan ON public.sanglocbaodongdo USING btree (ma_benh_nhan) WHERE (ma_benh_nhan IS NOT NULL);


--
-- Name: idx_sanglocbaodongdo_nguyco_thoigian; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sanglocbaodongdo_nguyco_thoigian ON public.sanglocbaodongdo USING btree (thoi_diem_hoan_tat DESC) WHERE co_nguy_co_phan_ve;


--
-- Name: idx_tai_khoan_vai_tro; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tai_khoan_vai_tro ON public.taikhoan USING btree (ma_vai_tro);


--
-- Name: idx_tbntb_phien; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tbntb_phien ON public.thietbinhanthongbao USING btree (ma_phien_dang_nhap);


--
-- Name: idx_tbntb_tai_khoan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tbntb_tai_khoan ON public.thietbinhanthongbao USING btree (ma_tai_khoan);


--
-- Name: idx_tepdinhkem_ma_ho_so; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tepdinhkem_ma_ho_so ON public.tepdinhkem USING btree (ma_ho_so);


--
-- Name: idx_tepdinhkem_tai_khoan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tepdinhkem_tai_khoan ON public.tepdinhkem USING btree (ma_tai_khoan);


--
-- Name: idx_thong_bao_chua_doc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_thong_bao_chua_doc ON public.thongbao USING btree (ma_tai_khoan) WHERE ((thoi_diem_doc IS NULL) AND (thoi_diem_xoa IS NULL));


--
-- Name: idx_thong_bao_loai; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_thong_bao_loai ON public.thongbao USING btree (ma_loai_thong_bao);


--
-- Name: idx_thong_bao_tai_khoan_thoi_diem; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_thong_bao_tai_khoan_thoi_diem ON public.thongbao USING btree (ma_tai_khoan, thoi_diem_tao DESC);


--
-- Name: idx_ton_thuong_cap_phien; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ton_thuong_cap_phien ON public.chitiettonthuongcaptinh USING btree (ma_phien_kham);


--
-- Name: idx_tra_loi_phien; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tra_loi_phien ON public.phieutraloi USING btree (ma_phien_kham) WHERE (ma_phien_kham IS NOT NULL);


--
-- Name: idx_vitritonthuong_dot; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vitritonthuong_dot ON public.vitritonthuong USING btree (ma_dot_ton_thuong_da);


--
-- Name: idx_vtqh_nguoi_gan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vtqh_nguoi_gan ON public.vaitroquyenhan USING btree (ma_nguoi_gan);


--
-- Name: idx_vtqh_quyen_han; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vtqh_quyen_han ON public.vaitroquyenhan USING btree (ma_quyen_han);


--
-- Name: uq_ma_khoi_phuc_con_hieu_luc; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_ma_khoi_phuc_con_hieu_luc ON public.makhoiphuc USING btree (ma_tai_khoan) WHERE ((thoi_diem_su_dung IS NULL) AND (thoi_diem_vo_hieu IS NULL));


--
-- Name: uq_mau_ba_dang_dung; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mau_ba_dang_dung ON public.maubieu USING btree (ma_code) WHERE (((loai_mau)::text = 'BENH_AN'::text) AND ((trang_thai)::text = 'DANG_DUNG'::text));


--
-- Name: uq_mau_bieu_code_dang_dung; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mau_bieu_code_dang_dung ON public.maubieu USING btree (ma_code) WHERE ((trang_thai)::text = 'DANG_DUNG'::text);


--
-- Name: uq_mau_bieu_phan_loai_dang_dung; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_mau_bieu_phan_loai_dang_dung ON public.maubieu USING btree (loai_mau) WHERE (((loai_mau)::text = 'PHAN_LOAI'::text) AND ((trang_thai)::text = 'DANG_DUNG'::text));


--
-- Name: uq_refresh_token_chua_su_dung; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_refresh_token_chua_su_dung ON public.refreshtoken USING btree (ma_phien_dang_nhap) WHERE (thoi_diem_da_su_dung IS NULL);


--
-- Name: uq_tai_khoan_ten_dang_nhap; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_tai_khoan_ten_dang_nhap ON public.taikhoan USING btree (lower((ten_dang_nhap)::text));


--
-- Name: uq_tbntb_token_hieu_luc; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_tbntb_token_hieu_luc ON public.thietbinhanthongbao USING btree (nha_cung_cap, token) WHERE (thoi_diem_vo_hieu IS NULL);


--
-- Name: v_chidinhcanlamsang_tong_quan _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.v_chidinhcanlamsang_tong_quan WITH (security_invoker='true') AS
 SELECT c.ma_chi_dinh,
    c.ma_phien_kham,
    pk.ma_ho_so,
    h.ma_benh_nhan,
    pk.loai_benh_an,
    c.ma_bac_si,
    c.muc_do_uu_tien,
    c.trang_thai,
    c.thoi_diem_chi_dinh,
    count(i.ma_chi_tiet) FILTER (WHERE ((i.trang_thai)::text <> 'HUY'::text)) AS so_muc,
    count(i.ma_chi_tiet) FILTER (WHERE ((i.trang_thai)::text = 'CO_KET_QUA'::text)) AS so_muc_co_ket_qua,
    array_agg(i.ma_can_lam_sang ORDER BY i.ma_chi_tiet) FILTER (WHERE ((i.trang_thai)::text = 'CHO_KET_QUA'::text)) AS cac_muc_dang_cho
   FROM (((public.chidinhcanlamsang c
     JOIN public.phienkham pk ON ((pk.ma_phien_kham = c.ma_phien_kham)))
     JOIN public.hosobenhan h ON ((h.ma_ho_so = pk.ma_ho_so)))
     LEFT JOIN public.chitietchidinhcanlamsang i ON ((i.ma_chi_dinh = c.ma_chi_dinh)))
  GROUP BY c.ma_chi_dinh, pk.ma_phien_kham, h.ma_ho_so;


--
-- Name: anhchuptonthuong trg_anhchuptonthuong_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_anhchuptonthuong_cap_nhat BEFORE UPDATE ON public.anhchuptonthuong FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: benhanmaydaycap trg_benhanmaydaycap_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_benhanmaydaycap_cap_nhat BEFORE UPDATE ON public.benhanmaydaycap FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: cauhoi trg_cauhoi_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cauhoi_khoa BEFORE INSERT OR DELETE OR UPDATE ON public.cauhoi FOR EACH ROW EXECUTE FUNCTION public.fn_trg_cauhoi();


--
-- Name: cautraloi trg_cautraloi_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cautraloi_khoa BEFORE INSERT OR DELETE OR UPDATE ON public.cautraloi FOR EACH ROW EXECUTE FUNCTION public.fn_trg_cautraloi();


--
-- Name: cautraloiluachon trg_cautraloiluachon_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cautraloiluachon_khoa BEFORE INSERT OR DELETE OR UPDATE ON public.cautraloiluachon FOR EACH ROW EXECUTE FUNCTION public.fn_trg_cautraloiluachon();


--
-- Name: chidinhcanlamsang trg_chidinhcanlamsang_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chidinhcanlamsang_cap_nhat BEFORE UPDATE ON public.chidinhcanlamsang FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: chidinhcanlamsang trg_chidinhcanlamsang_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chidinhcanlamsang_khoa BEFORE UPDATE ON public.chidinhcanlamsang FOR EACH ROW EXECUTE FUNCTION public.fn_trg_chidinhcanlamsang();


--
-- Name: chitietchidinhcanlamsang trg_chitietchidinhcanlamsang_kiem_tra; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chitietchidinhcanlamsang_kiem_tra BEFORE INSERT OR UPDATE ON public.chitietchidinhcanlamsang FOR EACH ROW EXECUTE FUNCTION public.fn_trg_chitietchidinhcanlamsang();


--
-- Name: chitietchidinhcanlamsang trg_chitietchidinhcanlamsang_trang_thai; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chitietchidinhcanlamsang_trang_thai AFTER INSERT OR DELETE OR UPDATE ON public.chitietchidinhcanlamsang FOR EACH ROW EXECUTE FUNCTION public.fn_trg_chitietchidinhcanlamsang_trang_thai();


--
-- Name: hosobenhan trg_chon_mau_ho_so; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chon_mau_ho_so BEFORE INSERT OR UPDATE ON public.hosobenhan FOR EACH ROW EXECUTE FUNCTION public.fn_trg_chon_mau_benh_an();


--
-- Name: phienkham trg_chon_mau_phien; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chon_mau_phien BEFORE INSERT OR UPDATE ON public.phienkham FOR EACH ROW EXECUTE FUNCTION public.fn_trg_chon_mau_benh_an();


--
-- Name: maubieu trg_chu_mau_benh_an; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chu_mau_benh_an BEFORE INSERT OR DELETE OR UPDATE ON public.maubieu FOR EACH ROW EXECUTE FUNCTION public.fn_trg_chu_mau_benh_an();


--
-- Name: chukytheodoiuas7 trg_chukyuas7_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chukyuas7_cap_nhat BEFORE UPDATE ON public.chukytheodoiuas7 FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: dauhieusinhton trg_dauhieusinhton_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_dauhieusinhton_cap_nhat BEFORE UPDATE ON public.dauhieusinhton FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: donthuoc trg_donthuoc_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_donthuoc_cap_nhat BEFORE UPDATE ON public.donthuoc FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: dottonthuongda trg_dottonthuongda_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_dottonthuongda_cap_nhat BEFORE UPDATE ON public.dottonthuongda FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: phieutraloi trg_giu_phien_tra_loi; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_giu_phien_tra_loi BEFORE DELETE OR UPDATE ON public.phieutraloi FOR EACH ROW EXECUTE FUNCTION public.fn_trg_giu_phien_tra_loi();


--
-- Name: hosobenhan trg_hosobenhan_thong_tin_huy; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_hosobenhan_thong_tin_huy BEFORE INSERT OR UPDATE OF trang_thai ON public.hosobenhan FOR EACH ROW EXECUTE FUNCTION public.fn_hosobenhan_thong_tin_huy();


--
-- Name: ketquaproms trg_ketquaproms_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_ketquaproms_cap_nhat BEFORE UPDATE ON public.ketquaproms FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: ketquacanlamsangcap trg_kqcls_cap_cap_nhat_cha; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_kqcls_cap_cap_nhat_cha AFTER INSERT OR UPDATE ON public.ketquacanlamsangcap FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_cha_kqcls();


--
-- Name: ketquacanlamsang trg_kqcls_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_kqcls_cap_nhat BEFORE UPDATE ON public.ketquacanlamsang FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: ketquacanlamsangman trg_kqcls_man_cap_nhat_cha; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_kqcls_man_cap_nhat_cha AFTER INSERT OR UPDATE ON public.ketquacanlamsangman FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_cha_kqcls();


--
-- Name: loainghiemphap trg_loainghiemphap_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_loainghiemphap_cap_nhat BEFORE UPDATE ON public.loainghiemphap FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: luachon trg_luachon_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_luachon_khoa BEFORE INSERT OR DELETE OR UPDATE ON public.luachon FOR EACH ROW EXECUTE FUNCTION public.fn_trg_luachon();


--
-- Name: maubieu trg_maubieu_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_maubieu_cap_nhat BEFORE UPDATE ON public.maubieu FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: maubieu trg_maubieu_vong_doi; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_maubieu_vong_doi BEFORE DELETE OR UPDATE ON public.maubieu FOR EACH ROW EXECUTE FUNCTION public.fn_trg_maubieu();


--
-- Name: nguoi trg_nguoi_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_nguoi_cap_nhat BEFORE UPDATE ON public.nguoi FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: nhatkyaashangngay trg_nhatkyaashangngay_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_nhatkyaashangngay_cap_nhat BEFORE UPDATE ON public.nhatkyaashangngay FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: nhatkyuashangngay trg_nhatkyuashangngay_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_nhatkyuashangngay_cap_nhat BEFORE UPDATE ON public.nhatkyuashangngay FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: phanmau trg_phanmau_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_phanmau_khoa BEFORE INSERT OR DELETE OR UPDATE ON public.phanmau FOR EACH ROW EXECUTE FUNCTION public.fn_trg_phanmau();


--
-- Name: phiendangnhap trg_phiendangnhap_vo_hieu_thiet_bi; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_phiendangnhap_vo_hieu_thiet_bi AFTER UPDATE OF thoi_diem_thu_hoi ON public.phiendangnhap FOR EACH ROW EXECUTE FUNCTION public.fn_vo_hieu_thiet_bi_theo_phien();


--
-- Name: phiennghiemphapkichthich trg_phiennp_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_phiennp_cap_nhat BEFORE UPDATE ON public.phiennghiemphapkichthich FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: phieuphanloai trg_phieuphanloai_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_phieuphanloai_khoa BEFORE INSERT OR DELETE OR UPDATE ON public.phieuphanloai FOR EACH ROW EXECUTE FUNCTION public.fn_trg_phieuphanloai();


--
-- Name: phieutraloi trg_phieutraloi_khoa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_phieutraloi_khoa BEFORE INSERT OR DELETE OR UPDATE ON public.phieutraloi FOR EACH ROW EXECUTE FUNCTION public.fn_trg_phieutraloi();


--
-- Name: cautraloiluachon trg_quyen_ghi_lua_chon; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_quyen_ghi_lua_chon BEFORE INSERT OR DELETE OR UPDATE ON public.cautraloiluachon FOR EACH ROW EXECUTE FUNCTION public.fn_trg_quyen_ghi_cau_tra_loi();


--
-- Name: cautraloi trg_quyen_ghi_tra_loi; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_quyen_ghi_tra_loi BEFORE INSERT OR DELETE OR UPDATE ON public.cautraloi FOR EACH ROW EXECUTE FUNCTION public.fn_trg_quyen_ghi_cau_tra_loi();


--
-- Name: quyenhan trg_quyenhan_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_quyenhan_cap_nhat BEFORE UPDATE ON public.quyenhan FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: sanglocbaodongdo trg_sanglocbaodongdo_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sanglocbaodongdo_cap_nhat BEFORE UPDATE ON public.sanglocbaodongdo FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian();


--
-- Name: taikhoan trg_taikhoan_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_taikhoan_cap_nhat BEFORE UPDATE ON public.taikhoan FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: taikhoan trg_taikhoan_thu_hoi_phien; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_taikhoan_thu_hoi_phien AFTER UPDATE OF trang_thai_hoat_dong, mat_khau_ma_hoa ON public.taikhoan FOR EACH ROW EXECUTE FUNCTION public.fn_thu_hoi_phien_theo_tai_khoan();


--
-- Name: taikhoan trg_taikhoan_vo_hieu_thiet_bi; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_taikhoan_vo_hieu_thiet_bi AFTER UPDATE OF trang_thai_hoat_dong ON public.taikhoan FOR EACH ROW EXECUTE FUNCTION public.fn_vo_hieu_thiet_bi_theo_tai_khoan();


--
-- Name: tepdinhkem trg_tepdinhkem_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_tepdinhkem_cap_nhat BEFORE UPDATE ON public.tepdinhkem FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: thietbinhanthongbao trg_thietbinhanthongbao_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_thietbinhanthongbao_cap_nhat BEFORE UPDATE ON public.thietbinhanthongbao FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: thuoc trg_thuoc_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_thuoc_cap_nhat BEFORE UPDATE ON public.thuoc FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: vaitro trg_vaitro_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vaitro_cap_nhat BEFORE UPDATE ON public.vaitro FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: vitritonthuong trg_vitritonthuong_cap_nhat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vitritonthuong_cap_nhat BEFORE UPDATE ON public.vitritonthuong FOR EACH ROW EXECUTE FUNCTION public.fn_cap_nhat_thoi_gian('protect_tao');


--
-- Name: anhchuptonthuong fk_anh_vitri_cung_dot; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anhchuptonthuong
    ADD CONSTRAINT fk_anh_vitri_cung_dot FOREIGN KEY (ma_vi_tri_ton_thuong, ma_dot_ton_thuong_da) REFERENCES public.vitritonthuong(ma_vi_tri_ton_thuong, ma_dot_ton_thuong_da) ON DELETE RESTRICT;


--
-- Name: anhchuptonthuong fk_anhtonthuong_dottonthuongda; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anhchuptonthuong
    ADD CONSTRAINT fk_anhtonthuong_dottonthuongda FOREIGN KEY (ma_dot_ton_thuong_da) REFERENCES public.dottonthuongda(ma_dot_ton_thuong_da) ON DELETE RESTRICT;


--
-- Name: anhchuptonthuong fk_anhtonthuong_tepdinhkem; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anhchuptonthuong
    ADD CONSTRAINT fk_anhtonthuong_tepdinhkem FOREIGN KEY (ma_tep_dinh_kem) REFERENCES public.tepdinhkem(ma_tep_dinh_kem) ON DELETE RESTRICT;


--
-- Name: anhchuptonthuong fk_anhtonthuong_vitritonthuong; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anhchuptonthuong
    ADD CONSTRAINT fk_anhtonthuong_vitritonthuong FOREIGN KEY (ma_vi_tri_ton_thuong) REFERENCES public.vitritonthuong(ma_vi_tri_ton_thuong) ON DELETE RESTRICT;


--
-- Name: benhnhan fk_benh_nhan_nguoi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhnhan
    ADD CONSTRAINT fk_benh_nhan_nguoi FOREIGN KEY (ma_benh_nhan) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: benhanmaydaycap fk_benhanmaydaycap_hoso; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhanmaydaycap
    ADD CONSTRAINT fk_benhanmaydaycap_hoso FOREIGN KEY (ma_ho_so, loai_benh_an) REFERENCES public.hosobenhan(ma_ho_so, loai_benh_an) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: benhanmaydayman fk_benhanmaydayman_hoso; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhanmaydayman
    ADD CONSTRAINT fk_benhanmaydayman_hoso FOREIGN KEY (ma_ho_so, loai_benh_an) REFERENCES public.hosobenhan(ma_ho_so, loai_benh_an) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: benhsucacdotbenhtruoc fk_benhsucacdotbenhtruoc_benh_an_man; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benhsucacdotbenhtruoc
    ADD CONSTRAINT fk_benhsucacdotbenhtruoc_benh_an_man FOREIGN KEY (ma_ho_so) REFERENCES public.benhanmaydayman(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: cauhoi fk_cau_hoi_cha; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT fk_cau_hoi_cha FOREIGN KEY (ma_cau_hoi_cha, ma_mau) REFERENCES public.cauhoi(ma_cau_hoi, ma_mau) ON DELETE CASCADE;


--
-- Name: cauhoi fk_cau_hoi_phan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cauhoi
    ADD CONSTRAINT fk_cau_hoi_phan FOREIGN KEY (ma_phan, ma_mau) REFERENCES public.phanmau(ma_phan, ma_mau) ON DELETE CASCADE;


--
-- Name: cautraloi fk_cau_tra_loi_cau_hoi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloi
    ADD CONSTRAINT fk_cau_tra_loi_cau_hoi FOREIGN KEY (ma_cau_hoi, ma_mau, loai_cau_hoi) REFERENCES public.cauhoi(ma_cau_hoi, ma_mau, loai_cau_hoi) ON DELETE RESTRICT;


--
-- Name: cautraloi fk_cau_tra_loi_lua_chon; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloi
    ADD CONSTRAINT fk_cau_tra_loi_lua_chon FOREIGN KEY (ma_lua_chon, ma_cau_hoi) REFERENCES public.luachon(ma_lua_chon, ma_cau_hoi) ON DELETE RESTRICT;


--
-- Name: cautraloi fk_cau_tra_loi_phieu; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloi
    ADD CONSTRAINT fk_cau_tra_loi_phieu FOREIGN KEY (ma_phieu, ma_mau) REFERENCES public.phieutraloi(ma_phieu, ma_mau) ON DELETE CASCADE;


--
-- Name: chidinhcanlamsang fk_cdcls_bac_si; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chidinhcanlamsang
    ADD CONSTRAINT fk_cdcls_bac_si FOREIGN KEY (ma_bac_si) REFERENCES public.nhanvien(ma_nhan_vien) ON DELETE RESTRICT;


--
-- Name: chidinhcanlamsang fk_cdcls_nguoi_huy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chidinhcanlamsang
    ADD CONSTRAINT fk_cdcls_nguoi_huy FOREIGN KEY (ma_nguoi_huy) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: chidinhcanlamsang fk_cdcls_phien_kham; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chidinhcanlamsang
    ADD CONSTRAINT fk_cdcls_phien_kham FOREIGN KEY (ma_phien_kham) REFERENCES public.phienkham(ma_phien_kham) ON DELETE RESTRICT;


--
-- Name: chitietketquanghiemphap fk_chi_tiet_kqnp_loai; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietketquanghiemphap
    ADD CONSTRAINT fk_chi_tiet_kqnp_loai FOREIGN KEY (loai_nghiem_phap) REFERENCES public.loainghiemphap(ma_nghiem_phap) ON DELETE RESTRICT;


--
-- Name: chitietketquanghiemphap fk_chi_tiet_kqnp_phien; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietketquanghiemphap
    ADD CONSTRAINT fk_chi_tiet_kqnp_phien FOREIGN KEY (ma_phien_nghiem_phap) REFERENCES public.phiennghiemphapkichthich(ma_phien_nghiem_phap) ON DELETE RESTRICT;


--
-- Name: chidanngungthuoc fk_chidanngungthuoc_donthuoc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chidanngungthuoc
    ADD CONSTRAINT fk_chidanngungthuoc_donthuoc FOREIGN KEY (ma_don_thuoc) REFERENCES public.donthuoc(ma_don_thuoc) ON DELETE RESTRICT;


--
-- Name: chitietdonthuoc fk_chitietdonthuoc_donthuoc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietdonthuoc
    ADD CONSTRAINT fk_chitietdonthuoc_donthuoc FOREIGN KEY (ma_don_thuoc) REFERENCES public.donthuoc(ma_don_thuoc) ON DELETE RESTRICT;


--
-- Name: chitietdonthuoc fk_chitietdonthuoc_thuoc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietdonthuoc
    ADD CONSTRAINT fk_chitietdonthuoc_thuoc FOREIGN KEY (ma_thuoc) REFERENCES public.thuoc(ma_thuoc) ON DELETE RESTRICT;


--
-- Name: chitiettonthuongcaptinh fk_chitiettonthuongcaptinh_phien_cap; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitiettonthuongcaptinh
    ADD CONSTRAINT fk_chitiettonthuongcaptinh_phien_cap FOREIGN KEY (ma_phien_kham) REFERENCES public.phienkhamcap(ma_phien_kham) ON DELETE RESTRICT;


--
-- Name: chitiettonthuongsanphu fk_chitiettonthuongsanphu_phien_man; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitiettonthuongsanphu
    ADD CONSTRAINT fk_chitiettonthuongsanphu_phien_man FOREIGN KEY (ma_phien_kham) REFERENCES public.phienkhamman(ma_phien_kham) ON DELETE RESTRICT;


--
-- Name: chukytheodoiuas7 fk_chukyuas7_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chukytheodoiuas7
    ADD CONSTRAINT fk_chukyuas7_benhnhan FOREIGN KEY (ma_benh_nhan) REFERENCES public.benhnhan(ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: chitietchidinhcanlamsang fk_ctcdcls_chi_dinh; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietchidinhcanlamsang
    ADD CONSTRAINT fk_ctcdcls_chi_dinh FOREIGN KEY (ma_chi_dinh) REFERENCES public.chidinhcanlamsang(ma_chi_dinh) ON DELETE RESTRICT;


--
-- Name: chitietchidinhcanlamsang fk_ctcdcls_danh_muc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietchidinhcanlamsang
    ADD CONSTRAINT fk_ctcdcls_danh_muc FOREIGN KEY (ma_can_lam_sang) REFERENCES public.danhmuccanlamsang(ma_can_lam_sang) ON DELETE RESTRICT;


--
-- Name: chitietchidinhcanlamsang fk_ctcdcls_ket_qua; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietchidinhcanlamsang
    ADD CONSTRAINT fk_ctcdcls_ket_qua FOREIGN KEY (ma_ket_qua_can_lam_sang) REFERENCES public.ketquacanlamsang(ma_ket_qua_can_lam_sang) ON DELETE RESTRICT;


--
-- Name: cautraloiluachon fk_ctllc_cau_tra_loi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloiluachon
    ADD CONSTRAINT fk_ctllc_cau_tra_loi FOREIGN KEY (ma_cau_tra_loi, ma_cau_hoi, loai_cau_hoi) REFERENCES public.cautraloi(ma_cau_tra_loi, ma_cau_hoi, loai_cau_hoi) ON DELETE CASCADE;


--
-- Name: cautraloiluachon fk_ctllc_lua_chon; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cautraloiluachon
    ADD CONSTRAINT fk_ctllc_lua_chon FOREIGN KEY (ma_lua_chon, ma_cau_hoi) REFERENCES public.luachon(ma_lua_chon, ma_cau_hoi) ON DELETE RESTRICT;


--
-- Name: danhgiamucdohoatdongbenh fk_danhgia_nguoi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.danhgiamucdohoatdongbenh
    ADD CONSTRAINT fk_danhgia_nguoi FOREIGN KEY (ma_nguoi_danh_gia) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: danhgiamucdohoatdongbenh fk_danhgiahoatdong_phienkhamman; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.danhgiamucdohoatdongbenh
    ADD CONSTRAINT fk_danhgiahoatdong_phienkhamman FOREIGN KEY (ma_phien_kham_man) REFERENCES public.phienkhamman(ma_phien_kham) ON DELETE RESTRICT;


--
-- Name: dauhieusinhton fk_dauhieusinhton_bacsi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dauhieusinhton
    ADD CONSTRAINT fk_dauhieusinhton_bacsi FOREIGN KEY (ma_bac_si) REFERENCES public.nhanvien(ma_nhan_vien) ON DELETE RESTRICT;


--
-- Name: dauhieusinhton fk_dauhieusinhton_phienkham; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dauhieusinhton
    ADD CONSTRAINT fk_dauhieusinhton_phienkham FOREIGN KEY (ma_phien_kham) REFERENCES public.phienkham(ma_phien_kham) ON DELETE RESTRICT;


--
-- Name: donthuoc fk_donthuoc_hosobenhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donthuoc
    ADD CONSTRAINT fk_donthuoc_hosobenhan FOREIGN KEY (ma_ho_so) REFERENCES public.hosobenhan(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: donthuoc fk_donthuoc_phien_hoso; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.donthuoc
    ADD CONSTRAINT fk_donthuoc_phien_hoso FOREIGN KEY (ma_phien_kham, ma_ho_so) REFERENCES public.phienkham(ma_phien_kham, ma_ho_so) ON DELETE RESTRICT;


--
-- Name: dottonthuongda fk_dottonthuongda_benhanman; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dottonthuongda
    ADD CONSTRAINT fk_dottonthuongda_benhanman FOREIGN KEY (ma_ho_so_man) REFERENCES public.benhanmaydayman(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: dottonthuongda fk_dottonthuongda_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dottonthuongda
    ADD CONSTRAINT fk_dottonthuongda_benhnhan FOREIGN KEY (ma_benh_nhan) REFERENCES public.benhnhan(ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: dottonthuongda fk_dottonthuongda_cung_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dottonthuongda
    ADD CONSTRAINT fk_dottonthuongda_cung_benhnhan FOREIGN KEY (ma_ho_so_man, ma_benh_nhan) REFERENCES public.hosobenhan(ma_ho_so, ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: hoancanhkhoiphatdiung fk_hoancanhkhoiphatdiung_hoso; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hoancanhkhoiphatdiung
    ADD CONSTRAINT fk_hoancanhkhoiphatdiung_hoso FOREIGN KEY (ma_ho_so) REFERENCES public.hosobenhan(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: hosobenhan fk_hoso_bat_buoc_cap; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT fk_hoso_bat_buoc_cap FOREIGN KEY (ma_subtype_cap) REFERENCES public.benhanmaydaycap(ma_ho_so) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: hosobenhan fk_hoso_bat_buoc_man; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT fk_hoso_bat_buoc_man FOREIGN KEY (ma_subtype_man) REFERENCES public.benhanmaydayman(ma_ho_so) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: hosobenhan fk_hosobenhan_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT fk_hosobenhan_benhnhan FOREIGN KEY (ma_benh_nhan) REFERENCES public.benhnhan(ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: hosobenhan fk_hosobenhan_nguoi_huy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT fk_hosobenhan_nguoi_huy FOREIGN KEY (ma_nguoi_huy) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: ketquaproms fk_ketquaproms_phienkhamman; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquaproms
    ADD CONSTRAINT fk_ketquaproms_phienkhamman FOREIGN KEY (ma_phien_kham_man) REFERENCES public.phienkhamman(ma_phien_kham) ON DELETE RESTRICT;


--
-- Name: khoaphong fk_khoa_phong_chi_nhanh; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.khoaphong
    ADD CONSTRAINT fk_khoa_phong_chi_nhanh FOREIGN KEY (ma_chi_nhanh) REFERENCES public.chinhanh(ma_chi_nhanh) ON DELETE RESTRICT;


--
-- Name: ketquacanlamsang fk_kqcls_bat_buoc_cap; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsang
    ADD CONSTRAINT fk_kqcls_bat_buoc_cap FOREIGN KEY (ma_subtype_cap) REFERENCES public.ketquacanlamsangcap(ma_ket_qua_can_lam_sang) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: ketquacanlamsang fk_kqcls_bat_buoc_man; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsang
    ADD CONSTRAINT fk_kqcls_bat_buoc_man FOREIGN KEY (ma_subtype_man) REFERENCES public.ketquacanlamsangman(ma_ket_qua_can_lam_sang) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: ketquacanlamsangcap fk_kqcls_cap_cha; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsangcap
    ADD CONSTRAINT fk_kqcls_cap_cha FOREIGN KEY (ma_ket_qua_can_lam_sang, loai_ket_qua_can_lam_sang) REFERENCES public.ketquacanlamsang(ma_ket_qua_can_lam_sang, loai_ket_qua_can_lam_sang) ON DELETE CASCADE;


--
-- Name: ketquacanlamsangman fk_kqcls_man_cha; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsangman
    ADD CONSTRAINT fk_kqcls_man_cha FOREIGN KEY (ma_ket_qua_can_lam_sang, loai_ket_qua_can_lam_sang) REFERENCES public.ketquacanlamsang(ma_ket_qua_can_lam_sang, loai_ket_qua_can_lam_sang) ON DELETE CASCADE;


--
-- Name: ketquacanlamsang fk_kqcls_phien_kham; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ketquacanlamsang
    ADD CONSTRAINT fk_kqcls_phien_kham FOREIGN KEY (ma_phien_kham, loai_ket_qua_can_lam_sang) REFERENCES public.phienkham(ma_phien_kham, loai_benh_an) ON DELETE RESTRICT;


--
-- Name: chitietketquanghiemphap fk_kqnp_phanloai; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitietketquanghiemphap
    ADD CONSTRAINT fk_kqnp_phanloai FOREIGN KEY (loai_nghiem_phap, la_can_nguyen_khac) REFERENCES public.loainghiemphap(ma_nghiem_phap, la_can_nguyen_khac) ON DELETE RESTRICT;


--
-- Name: luachon fk_lua_chon_cau_hoi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.luachon
    ADD CONSTRAINT fk_lua_chon_cau_hoi FOREIGN KEY (ma_cau_hoi, loai_cau_hoi) REFERENCES public.cauhoi(ma_cau_hoi, loai_cau_hoi) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: makhoiphuc fk_ma_khoi_phuc_tai_khoan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.makhoiphuc
    ADD CONSTRAINT fk_ma_khoi_phuc_tai_khoan FOREIGN KEY (ma_tai_khoan) REFERENCES public.taikhoan(ma_tai_khoan) ON DELETE RESTRICT;


--
-- Name: maubieu fk_mau_bieu_loai; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maubieu
    ADD CONSTRAINT fk_mau_bieu_loai FOREIGN KEY (loai_mau) REFERENCES public.danhmucloaimau(ma_loai_mau) ON DELETE RESTRICT;


--
-- Name: maubieu fk_mau_bieu_nguoi_tao; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maubieu
    ADD CONSTRAINT fk_mau_bieu_nguoi_tao FOREIGN KEY (ma_nguoi_tao) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: nhanvien fk_nhan_vien_chi_nhanh; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhanvien
    ADD CONSTRAINT fk_nhan_vien_chi_nhanh FOREIGN KEY (ma_chi_nhanh) REFERENCES public.chinhanh(ma_chi_nhanh) ON DELETE RESTRICT;


--
-- Name: nhanvien fk_nhan_vien_nguoi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhanvien
    ADD CONSTRAINT fk_nhan_vien_nguoi FOREIGN KEY (ma_nhan_vien) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: nhatkyaashangngay fk_nhatkyaas_benhanman; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyaashangngay
    ADD CONSTRAINT fk_nhatkyaas_benhanman FOREIGN KEY (ma_ho_so_man) REFERENCES public.benhanmaydayman(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: nhatkyaashangngay fk_nhatkyaas_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyaashangngay
    ADD CONSTRAINT fk_nhatkyaas_benhnhan FOREIGN KEY (ma_benh_nhan) REFERENCES public.benhnhan(ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: nhatkyaashangngay fk_nhatkyaashangngay_cung_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyaashangngay
    ADD CONSTRAINT fk_nhatkyaashangngay_cung_benhnhan FOREIGN KEY (ma_ho_so_man, ma_benh_nhan) REFERENCES public.hosobenhan(ma_ho_so, ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: nhatkyuashangngay fk_nhatkyuas_benhanman; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyuashangngay
    ADD CONSTRAINT fk_nhatkyuas_benhanman FOREIGN KEY (ma_ho_so_man) REFERENCES public.benhanmaydayman(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: nhatkyuashangngay fk_nhatkyuas_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyuashangngay
    ADD CONSTRAINT fk_nhatkyuas_benhnhan FOREIGN KEY (ma_benh_nhan) REFERENCES public.benhnhan(ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: nhatkyuashangngay fk_nhatkyuas_chuky; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyuashangngay
    ADD CONSTRAINT fk_nhatkyuas_chuky FOREIGN KEY (ma_chu_ky) REFERENCES public.chukytheodoiuas7(ma_chu_ky) ON DELETE RESTRICT;


--
-- Name: nhatkyuashangngay fk_nhatkyuashangngay_cung_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyuashangngay
    ADD CONSTRAINT fk_nhatkyuashangngay_cung_benhnhan FOREIGN KEY (ma_ho_so_man, ma_benh_nhan) REFERENCES public.hosobenhan(ma_ho_so, ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: nhanvien fk_nv_khoa_cn; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhanvien
    ADD CONSTRAINT fk_nv_khoa_cn FOREIGN KEY (ma_khoa_phong, ma_chi_nhanh) REFERENCES public.khoaphong(ma_khoa_phong, ma_chi_nhanh);


--
-- Name: nhanvien fk_nv_phong_khoa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhanvien
    ADD CONSTRAINT fk_nv_phong_khoa FOREIGN KEY (ma_phong_kham, ma_khoa_phong) REFERENCES public.phongkham(ma_phong_kham, ma_khoa_phong);


--
-- Name: phanmau fk_phan_mau_mau; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phanmau
    ADD CONSTRAINT fk_phan_mau_mau FOREIGN KEY (ma_mau) REFERENCES public.maubieu(ma_mau) ON DELETE CASCADE;


--
-- Name: phienkham fk_phien_bat_buoc_cap; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT fk_phien_bat_buoc_cap FOREIGN KEY (ma_subtype_cap) REFERENCES public.phienkhamcap(ma_phien_kham) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: phienkham fk_phien_bat_buoc_man; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT fk_phien_bat_buoc_man FOREIGN KEY (ma_subtype_man) REFERENCES public.phienkhamman(ma_phien_kham) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: phiendangnhap fk_phien_dang_nhap_nguoi_thu_hoi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phiendangnhap
    ADD CONSTRAINT fk_phien_dang_nhap_nguoi_thu_hoi FOREIGN KEY (ma_nguoi_thu_hoi) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: phiendangnhap fk_phien_dang_nhap_tai_khoan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phiendangnhap
    ADD CONSTRAINT fk_phien_dang_nhap_tai_khoan FOREIGN KEY (ma_tai_khoan) REFERENCES public.taikhoan(ma_tai_khoan) ON DELETE RESTRICT;


--
-- Name: phiennghiemphapkichthich fk_phien_np_phien_kham_man; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phiennghiemphapkichthich
    ADD CONSTRAINT fk_phien_np_phien_kham_man FOREIGN KEY (ma_phien_kham) REFERENCES public.phienkhamman(ma_phien_kham) ON DELETE RESTRICT;


--
-- Name: phienkham fk_phienkham_bacsi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT fk_phienkham_bacsi FOREIGN KEY (ma_bac_si) REFERENCES public.nhanvien(ma_nhan_vien) ON DELETE RESTRICT;


--
-- Name: phienkham fk_phienkham_hoso; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT fk_phienkham_hoso FOREIGN KEY (ma_ho_so, loai_benh_an) REFERENCES public.hosobenhan(ma_ho_so, loai_benh_an);


--
-- Name: phienkham fk_phienkham_phong; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT fk_phienkham_phong FOREIGN KEY (ma_phong_kham) REFERENCES public.phongkham(ma_phong_kham) ON DELETE RESTRICT;


--
-- Name: phienkhamcap fk_phienkhamcap_phienkham; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkhamcap
    ADD CONSTRAINT fk_phienkhamcap_phienkham FOREIGN KEY (ma_phien_kham, loai_benh_an) REFERENCES public.phienkham(ma_phien_kham, loai_benh_an) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: phienkhamman fk_phienkhamman_phienkham; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkhamman
    ADD CONSTRAINT fk_phienkhamman_phienkham FOREIGN KEY (ma_phien_kham, loai_benh_an) REFERENCES public.phienkham(ma_phien_kham, loai_benh_an) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: phieuphanloai fk_phieu_phan_loai_nguoi_xac_nhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieuphanloai
    ADD CONSTRAINT fk_phieu_phan_loai_nguoi_xac_nhan FOREIGN KEY (ma_nguoi_xac_nhan) REFERENCES public.nhanvien(ma_nhan_vien) ON DELETE RESTRICT;


--
-- Name: phieuphanloai fk_phieu_phan_loai_phieu; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieuphanloai
    ADD CONSTRAINT fk_phieu_phan_loai_phieu FOREIGN KEY (ma_phieu, loai_mau) REFERENCES public.phieutraloi(ma_phieu, loai_mau) ON DELETE RESTRICT;


--
-- Name: phieutraloi fk_phieu_tra_loi_benh_nhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT fk_phieu_tra_loi_benh_nhan FOREIGN KEY (ma_benh_nhan) REFERENCES public.benhnhan(ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: phieutraloi fk_phieu_tra_loi_ho_so; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT fk_phieu_tra_loi_ho_so FOREIGN KEY (ma_ho_so, ma_benh_nhan) REFERENCES public.hosobenhan(ma_ho_so, ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: phieutraloi fk_phieu_tra_loi_mau; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT fk_phieu_tra_loi_mau FOREIGN KEY (ma_mau, loai_mau) REFERENCES public.maubieu(ma_mau, loai_mau) ON DELETE RESTRICT;


--
-- Name: phieutraloi fk_phieu_tra_loi_nguoi_tra_loi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT fk_phieu_tra_loi_nguoi_tra_loi FOREIGN KEY (ma_nguoi_tra_loi) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: phieutraloi fk_phieu_tra_loi_phan_loai; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT fk_phieu_tra_loi_phan_loai FOREIGN KEY (ma_subtype_phan_loai) REFERENCES public.phieuphanloai(ma_phieu) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: phongkham fk_phong_khoa_cn; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phongkham
    ADD CONSTRAINT fk_phong_khoa_cn FOREIGN KEY (ma_khoa_phong, ma_chi_nhanh) REFERENCES public.khoaphong(ma_khoa_phong, ma_chi_nhanh);


--
-- Name: phongkham fk_phongkham_chi_nhanh; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phongkham
    ADD CONSTRAINT fk_phongkham_chi_nhanh FOREIGN KEY (ma_chi_nhanh) REFERENCES public.chinhanh(ma_chi_nhanh) ON DELETE RESTRICT;


--
-- Name: refreshtoken fk_refresh_token_phien; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refreshtoken
    ADD CONSTRAINT fk_refresh_token_phien FOREIGN KEY (ma_phien_dang_nhap) REFERENCES public.phiendangnhap(ma_phien_dang_nhap) ON DELETE RESTRICT;


--
-- Name: refreshtoken fk_refresh_token_truoc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refreshtoken
    ADD CONSTRAINT fk_refresh_token_truoc FOREIGN KEY (ma_token_truoc) REFERENCES public.refreshtoken(ma_refresh_token) ON DELETE SET NULL;


--
-- Name: sanglocbaodongdo fk_sanglocbaodongdo_benhnhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sanglocbaodongdo
    ADD CONSTRAINT fk_sanglocbaodongdo_benhnhan FOREIGN KEY (ma_benh_nhan) REFERENCES public.benhnhan(ma_benh_nhan) ON DELETE RESTRICT;


--
-- Name: chitiettonthuongsanphu fk_sanphu_dacdiem; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chitiettonthuongsanphu
    ADD CONSTRAINT fk_sanphu_dacdiem FOREIGN KEY (ma_dac_diem_san_phu) REFERENCES public.dacdiemsanphu(ma_dac_diem_san_phu) ON DELETE RESTRICT;


--
-- Name: taikhoan fk_tai_khoan_nguoi; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taikhoan
    ADD CONSTRAINT fk_tai_khoan_nguoi FOREIGN KEY (ma_nguoi) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: taikhoan fk_tai_khoan_vai_tro; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taikhoan
    ADD CONSTRAINT fk_tai_khoan_vai_tro FOREIGN KEY (ma_vai_tro) REFERENCES public.vaitro(ma_vai_tro) ON DELETE RESTRICT;


--
-- Name: thietbinhanthongbao fk_tbntb_phien; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.thietbinhanthongbao
    ADD CONSTRAINT fk_tbntb_phien FOREIGN KEY (ma_phien_dang_nhap, ma_tai_khoan) REFERENCES public.phiendangnhap(ma_phien_dang_nhap, ma_tai_khoan) ON DELETE RESTRICT;


--
-- Name: thietbinhanthongbao fk_tbntb_tai_khoan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.thietbinhanthongbao
    ADD CONSTRAINT fk_tbntb_tai_khoan FOREIGN KEY (ma_tai_khoan) REFERENCES public.taikhoan(ma_tai_khoan) ON DELETE RESTRICT;


--
-- Name: tepdinhkem fk_tepdinhkem_hosobenhan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tepdinhkem
    ADD CONSTRAINT fk_tepdinhkem_hosobenhan FOREIGN KEY (ma_ho_so) REFERENCES public.hosobenhan(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: tepdinhkem fk_tepdinhkem_taikhoan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tepdinhkem
    ADD CONSTRAINT fk_tepdinhkem_taikhoan FOREIGN KEY (ma_tai_khoan) REFERENCES public.taikhoan(ma_tai_khoan) ON DELETE SET NULL;


--
-- Name: thongbao fk_thong_bao_loai; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.thongbao
    ADD CONSTRAINT fk_thong_bao_loai FOREIGN KEY (ma_loai_thong_bao) REFERENCES public.danhmucloaithongbao(ma_loai_thong_bao) ON DELETE RESTRICT;


--
-- Name: thongbao fk_thong_bao_tai_khoan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.thongbao
    ADD CONSTRAINT fk_thong_bao_tai_khoan FOREIGN KEY (ma_tai_khoan) REFERENCES public.taikhoan(ma_tai_khoan) ON DELETE RESTRICT;


--
-- Name: tiensubanthan fk_tiensubanthan_hoso; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tiensubanthan
    ADD CONSTRAINT fk_tiensubanthan_hoso FOREIGN KEY (ma_ho_so) REFERENCES public.hosobenhan(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: tinhtrangnhiemtrung fk_tinhtrangnhiemtrung_benh_an_cap; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tinhtrangnhiemtrung
    ADD CONSTRAINT fk_tinhtrangnhiemtrung_benh_an_cap FOREIGN KEY (ma_ho_so) REFERENCES public.benhanmaydaycap(ma_ho_so) ON DELETE RESTRICT;


--
-- Name: phieutraloi fk_tra_loi_phien_hoso; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT fk_tra_loi_phien_hoso FOREIGN KEY (ma_phien_kham, ma_ho_so) REFERENCES public.phienkham(ma_phien_kham, ma_ho_so);


--
-- Name: phieutraloi fk_tra_loi_phien_mau; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phieutraloi
    ADD CONSTRAINT fk_tra_loi_phien_mau FOREIGN KEY (ma_phien_kham, ma_mau) REFERENCES public.phienkham(ma_phien_kham, ma_mau);


--
-- Name: nhatkyuashangngay fk_uas_chuky_benhnhan_ngay; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nhatkyuashangngay
    ADD CONSTRAINT fk_uas_chuky_benhnhan_ngay FOREIGN KEY (ma_chu_ky, ma_benh_nhan, ngay_bat_dau_chu_ky) REFERENCES public.chukytheodoiuas7(ma_chu_ky, ma_benh_nhan, ngay_bat_dau) ON DELETE RESTRICT;


--
-- Name: vitritonthuong fk_vitritonthuong_dottonthuongda; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vitritonthuong
    ADD CONSTRAINT fk_vitritonthuong_dottonthuongda FOREIGN KEY (ma_dot_ton_thuong_da) REFERENCES public.dottonthuongda(ma_dot_ton_thuong_da) ON DELETE RESTRICT;


--
-- Name: vaitroquyenhan fk_vtqh_nguoi_gan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vaitroquyenhan
    ADD CONSTRAINT fk_vtqh_nguoi_gan FOREIGN KEY (ma_nguoi_gan) REFERENCES public.nguoi(ma_nguoi) ON DELETE RESTRICT;


--
-- Name: vaitroquyenhan fk_vtqh_quyen_han; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vaitroquyenhan
    ADD CONSTRAINT fk_vtqh_quyen_han FOREIGN KEY (ma_quyen_han) REFERENCES public.quyenhan(ma_quyen_han) ON DELETE CASCADE;


--
-- Name: vaitroquyenhan fk_vtqh_vai_tro; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vaitroquyenhan
    ADD CONSTRAINT fk_vtqh_vai_tro FOREIGN KEY (ma_vai_tro) REFERENCES public.vaitro(ma_vai_tro) ON DELETE CASCADE;


--
-- Name: hosobenhan hosobenhan_ma_mau_ban_dau_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hosobenhan
    ADD CONSTRAINT hosobenhan_ma_mau_ban_dau_fkey FOREIGN KEY (ma_mau_ban_dau) REFERENCES public.maubieu(ma_mau);


--
-- Name: phienkham phienkham_ma_mau_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phienkham
    ADD CONSTRAINT phienkham_ma_mau_fkey FOREIGN KEY (ma_mau) REFERENCES public.maubieu(ma_mau);


--
-- Name: cauhoi; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cauhoi ENABLE ROW LEVEL SECURITY;

--
-- Name: cautraloi; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cautraloi ENABLE ROW LEVEL SECURITY;

--
-- Name: cautraloiluachon; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cautraloiluachon ENABLE ROW LEVEL SECURITY;

--
-- Name: chidinhcanlamsang; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.chidinhcanlamsang ENABLE ROW LEVEL SECURITY;

--
-- Name: chitietchidinhcanlamsang; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.chitietchidinhcanlamsang ENABLE ROW LEVEL SECURITY;

--
-- Name: danhmuccanlamsang; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.danhmuccanlamsang ENABLE ROW LEVEL SECURITY;

--
-- Name: danhmucloaimau; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.danhmucloaimau ENABLE ROW LEVEL SECURITY;

--
-- Name: danhmucloaithongbao; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.danhmucloaithongbao ENABLE ROW LEVEL SECURITY;

--
-- Name: khoaphong; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.khoaphong ENABLE ROW LEVEL SECURITY;

--
-- Name: luachon; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.luachon ENABLE ROW LEVEL SECURITY;

--
-- Name: makhoiphuc; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.makhoiphuc ENABLE ROW LEVEL SECURITY;

--
-- Name: maubieu; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.maubieu ENABLE ROW LEVEL SECURITY;

--
-- Name: phanmau; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.phanmau ENABLE ROW LEVEL SECURITY;

--
-- Name: phiendangnhap; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.phiendangnhap ENABLE ROW LEVEL SECURITY;

--
-- Name: phieuphanloai; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.phieuphanloai ENABLE ROW LEVEL SECURITY;

--
-- Name: phieutraloi; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.phieutraloi ENABLE ROW LEVEL SECURITY;

--
-- Name: refreshtoken; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.refreshtoken ENABLE ROW LEVEL SECURITY;

--
-- Name: thietbinhanthongbao; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.thietbinhanthongbao ENABLE ROW LEVEL SECURITY;

--
-- Name: thongbao; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.thongbao ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict 2gmAZ3Q94fgaWVIUdg3r2oJxr8FoaVfHy7bihPJeigvkbWyeXCRZN8SUxoCypGQ

