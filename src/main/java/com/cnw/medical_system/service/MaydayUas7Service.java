package com.cnw.medical_system.service;

import com.cnw.medical_system.entity.TaiKhoan;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class MaydayUas7Service {
    private static final ZoneId CLINIC_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    private final MaydayRecordService records;

    public Map<String,Object> eligibility(TaiKhoan actor) {
        patientOnly(actor);
        Long userId=actor.getNguoi().getMaNguoi();
        List<Long> rows=jdbc.query("SELECT ma_ho_so FROM hosobenhan WHERE ma_benh_nhan=? AND loai_benh_an='MAN' AND trang_thai='in_progress' ORDER BY ma_ho_so DESC LIMIT 1",(rs,n)->rs.getLong(1),userId);
        Map<String,Object> result=new LinkedHashMap<>(); result.put("eligible",String.valueOf(!rows.isEmpty()));
        if(!rows.isEmpty())result.put("medical_record_id",String.valueOf(rows.get(0)));
        return result;
    }

    @Transactional
    public Map<String,Object> create(TaiKhoan actor,Map<String,Object> body) {
        patientOnly(actor);
        long recordId=id(body.get("medical_record_id"),"medical_record_id");
        Object rawDate=body.get("score_date"); if(rawDate==null)throw new MaydayApiException("1002","Thiếu score_date");
        if(!(rawDate instanceof String dateText))throw new MaydayApiException("1003","score_date sai kiểu dữ liệu");
        LocalDate date; try{date=LocalDate.parse(dateText);}catch(DateTimeParseException e){throw new MaydayApiException("1004","score_date không hợp lệ");}
        if(date.isAfter(LocalDate.now(CLINIC_ZONE)))throw new MaydayApiException("1004","score_date không được ở tương lai");
        Integer iss=score(body,"iss7"),hss=score(body,"hss7");
        Object noteRaw=body.get("note"); if(noteRaw!=null&&!(noteRaw instanceof String))throw new MaydayApiException("1003","note sai kiểu dữ liệu");
        String note=(String)noteRaw; if(note!=null&&(note.length()>500||note.matches("(?s).*<[^>]+>.*")))throw new MaydayApiException("1004","note không hợp lệ");
        Map<String,Object> record;
        try { record=records.get(recordId,actor); }
        catch (MaydayApiException exception) {
            if ("9998".equals(exception.getCode())) throw new MaydayApiException("1009", "Hồ sơ thuộc bệnh nhân khác");
            throw exception;
        }
        Object status=record.get("status"); if("completed".equals(status)||"cancelled".equals(status))throw new MaydayApiException("1010","Hồ sơ đã đóng");
        if (!"in_progress".equals(status) || !"MAN".equals(record.get("record_type"))) {
            throw new MaydayApiException("9994", "Chưa có bệnh án mạn tính đang điều trị");
        }
        try {
            Long id=jdbc.queryForObject("INSERT INTO nhatkyuashangngay(ma_ho_so_man,ma_benh_nhan,ngay_cham_diem,diem_san_phu_hss,diem_ngua_iss,trang_thai_ngay) VALUES(?,?,?,?,?,'HOP_LE') RETURNING ma_nhat_ky_uas",Long.class,recordId,actor.getNguoi().getMaNguoi(),date,hss,iss);
            Map<String,Object> out=new LinkedHashMap<>();out.put("id",String.valueOf(id));out.put("patient_id",String.valueOf(actor.getNguoi().getMaNguoi()));out.put("medical_record_id",String.valueOf(recordId));out.put("score_date",date.toString());out.put("iss7",String.valueOf(iss));out.put("hss7",String.valueOf(hss));out.put("uas7",String.valueOf(iss+hss));if(note!=null)out.put("note",note);return out;
        } catch(DuplicateKeyException e){throw new MaydayApiException("1010","Đã có điểm UAS7 cho ngày này");}
    }

    public List<Map<String,Object>> list(Long patientId,TaiKhoan actor) {
        assertPatientAccess(patientId,actor);
        boolean owner = !auth.isStaff(actor) && patientId.equals(actor.getNguoi().getMaNguoi());
        return jdbc.query("""
                SELECT j.ma_nhat_ky_uas, j.ma_benh_nhan, j.ma_ho_so_man, j.ngay_cham_diem,
                       j.diem_ngua_iss, j.diem_san_phu_hss, j.diem_uas_ngay,
                       r.trang_thai='in_progress' AND r.loai_benh_an='MAN' AS open_record
                FROM nhatkyuashangngay j JOIN hosobenhan r ON r.ma_ho_so=j.ma_ho_so_man
                WHERE j.ma_benh_nhan=? AND (? OR EXISTS (SELECT 1 FROM phienkham f WHERE f.ma_ho_so=r.ma_ho_so AND f.lan_kham_thu=1 AND f.ma_bac_si=?))
                ORDER BY j.ngay_cham_diem DESC, j.ma_nhat_ky_uas DESC
                """, (rs, n) -> {
            var result = scoreEntry(rs);
            result.put("editable", owner && rs.getBoolean("open_record"));
            return result;
        }, patientId, patientId.equals(actor.getNguoi().getMaNguoi()), actor.getNguoi().getMaNguoi());
    }

    @Transactional
    public Map<String,Object> update(long scoreId, TaiKhoan actor, Map<String,Object> body) {
        patientOnly(actor);
        long patientId = actor.getNguoi().getMaNguoi();
        int iss = score(body, "iss7"), hss = score(body, "hss7");
        var states = jdbc.query("""
                SELECT r.trang_thai FROM nhatkyuashangngay j JOIN hosobenhan r ON r.ma_ho_so=j.ma_ho_so_man
                WHERE j.ma_nhat_ky_uas=? AND j.ma_benh_nhan=? AND r.ma_benh_nhan=?
                  AND r.loai_benh_an='MAN'
                FOR UPDATE OF r
                """, (rs, n) -> rs.getString(1), scoreId, patientId, patientId);
        if (states.isEmpty()) throw new MaydayApiException("9992", "Không tìm thấy điểm UAS7");
        if (!"in_progress".equals(states.get(0))) {
            throw new MaydayApiException("1010", "Chỉ sửa điểm khi bệnh án mề đay mạn đang được theo dõi");
        }
        return jdbc.queryForObject("""
                UPDATE nhatkyuashangngay SET diem_ngua_iss=?, diem_san_phu_hss=?
                WHERE ma_nhat_ky_uas=? AND ma_benh_nhan=?
                RETURNING ma_nhat_ky_uas, ma_benh_nhan, ma_ho_so_man, ngay_cham_diem,
                          diem_ngua_iss, diem_san_phu_hss, diem_uas_ngay
                """, (rs, n) -> scoreEntry(rs), iss, hss, scoreId, patientId);
    }

    private Map<String,Object> scoreEntry(java.sql.ResultSet rs) throws java.sql.SQLException {
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("id", Long.toString(rs.getLong(1)));
        result.put("patient_id", Long.toString(rs.getLong(2)));
        result.put("medical_record_id", Long.toString(rs.getLong(3)));
        result.put("score_date", rs.getDate(4).toLocalDate().toString());
        result.put("iss7", Integer.toString(rs.getInt(5)));
        result.put("hss7", Integer.toString(rs.getInt(6)));
        result.put("uas7", Integer.toString(rs.getInt(7)));
        return result;
    }

    public Map<String,Object> week(Long patientId,TaiKhoan actor,String startDate) {
        assertPatientAccess(patientId,actor);
        LocalDate end=startDate==null?LocalDate.now(CLINIC_ZONE):parseDate(startDate); if(end.isAfter(LocalDate.now(CLINIC_ZONE)))throw new MaydayApiException("1004","start_date không được ở tương lai");
        LocalDate start=end.minusDays(6);
        Map<String,Object> agg=jdbc.queryForObject("SELECT COALESCE(sum(diem_uas_ngay),0) score,count(*) FILTER (WHERE trang_thai_ngay='HOP_LE') days FROM nhatkyuashangngay WHERE ma_benh_nhan=? AND EXISTS (SELECT 1 FROM hosobenhan r WHERE r.ma_ho_so=ma_ho_so_man AND (? OR EXISTS (SELECT 1 FROM phienkham f WHERE f.ma_ho_so=r.ma_ho_so AND f.lan_kham_thu=1 AND f.ma_bac_si=?))) AND ngay_cham_diem BETWEEN ? AND ?",(rs,n)->Map.of("score",rs.getInt("score"),"days",rs.getInt("days")),patientId, patientId.equals(actor.getNguoi().getMaNguoi()), actor.getNguoi().getMaNguoi(), start,end);
        int score=(Integer)agg.get("score"),days=(Integer)agg.get("days"); String label=score==0?"Không có":score<=15?"Nhẹ":score<=27?"Trung bình":"Nặng";
        List<Map<String,Object>> items=jdbc.query("SELECT ma_nhat_ky_uas id,ma_benh_nhan patient_id,ma_ho_so_man medical_record_id,ngay_cham_diem score_date,diem_ngua_iss iss7,diem_san_phu_hss hss7,diem_uas_ngay uas7 FROM nhatkyuashangngay WHERE ma_benh_nhan=? AND EXISTS (SELECT 1 FROM hosobenhan r WHERE r.ma_ho_so=ma_ho_so_man AND (? OR EXISTS (SELECT 1 FROM phienkham f WHERE f.ma_ho_so=r.ma_ho_so AND f.lan_kham_thu=1 AND f.ma_bac_si=?))) AND ngay_cham_diem BETWEEN ? AND ? ORDER BY ngay_cham_diem DESC,ma_nhat_ky_uas DESC",(rs,n)->{Map<String,Object> m=new LinkedHashMap<>();m.put("id",String.valueOf(rs.getLong("id")));m.put("patient_id",String.valueOf(rs.getLong("patient_id")));m.put("medical_record_id",String.valueOf(rs.getLong("medical_record_id")));m.put("score_date",rs.getDate("score_date").toLocalDate().toString());m.put("iss7",String.valueOf(rs.getInt("iss7")));m.put("hss7",String.valueOf(rs.getInt("hss7")));m.put("uas7",String.valueOf(rs.getInt("uas7")));return m;},patientId, patientId.equals(actor.getNguoi().getMaNguoi()), actor.getNguoi().getMaNguoi(), start,end);
        Map<String,Object> out=new LinkedHashMap<>();out.put("patient_id",String.valueOf(patientId));out.put("start_date",start.toString());out.put("end_date",end.toString());out.put("week_score",String.valueOf(score));out.put("severity_label",label);out.put("completed_days",String.valueOf(days));out.put("items",items);return out;
    }

    private void assertPatientAccess(Long patientId,TaiKhoan actor){if(patientId<=0)throw new MaydayApiException("1004","patient_id phải lớn hơn 0");if(jdbc.queryForObject("SELECT count(*) FROM benhnhan WHERE ma_benh_nhan=?",Integer.class,patientId)==0)throw new MaydayApiException("9992","Không tìm thấy bệnh nhân");if(!auth.isDoctor(actor)&&!patientId.equals(actor.getNguoi().getMaNguoi()))throw new MaydayApiException("1009","Không có quyền truy cập dữ liệu bệnh nhân");}
    private void patientOnly(TaiKhoan actor){if(auth.isStaff(actor))throw new MaydayApiException("1009","Chức năng dành cho bệnh nhân");}
    private int score(Map<String,Object> body,String key){Object v=body.get(key);if(v==null)throw new MaydayApiException("1002","Thiếu "+key);if(!(v instanceof String s)||!s.matches("-?[0-9]+"))throw new MaydayApiException("1003",key+" sai kiểu dữ liệu");try{int n=Integer.parseInt(s);if(n<0||n>3)throw new MaydayApiException("1004",key+" phải từ 0 đến 3");return n;}catch(NumberFormatException e){throw new MaydayApiException("1004",key+" không hợp lệ");}}
    private long id(Object v,String key){if(v==null)throw new MaydayApiException("1002","Thiếu "+key);if(!(v instanceof String)&&!(v instanceof Number)||v instanceof Number n&&n.doubleValue()%1!=0)throw new MaydayApiException("1003",key+" sai kiểu dữ liệu");try{long x=Long.parseLong(String.valueOf(v));if(x<=0)throw new MaydayApiException("1004",key+" phải lớn hơn 0");return x;}catch(NumberFormatException e){throw new MaydayApiException("1003",key+" sai định dạng");}}
    private LocalDate parseDate(String text){try{return LocalDate.parse(text);}catch(DateTimeParseException e){throw new MaydayApiException("1004","start_date không hợp lệ");}}
}
