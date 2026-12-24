package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.response.MaydayAttachmentResponse;
import com.cnw.medical_system.entity.TaiKhoan;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MaydayAttachmentService {
    private static final long MAX_FILE_SIZE = 10L * 1024 * 1024;
    private static final String COLUMNS = """
            SELECT t.ma_tep_dinh_kem, t.ma_ho_so, t.ten_tep_goc, t.dinh_dang_tep, t.loai_phuong_tien, t.phan_loai_muc_dich,
                   t.mo_ta_tep, t.thoi_diem_tao, t.ma_tai_khoan AS user_id
            FROM tepdinhkem t
            """;
    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    private final ObjectStorage storage;
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private MaydayRecordService records;

    /** Ảnh luôn thuộc một hồ sơ (tepdinhkem.ma_ho_so bắt buộc); bệnh nhân hoặc bác sĩ phụ trách được tải lên. */
    @Transactional
    public MaydayAttachmentResponse upload(TaiKhoan actor, MultipartFile file, String recordId, String category, String description) {
        validateFile(file);
        validateText(category, 100, "category");
        validateText(description, 1000, "description");
        long record = recordId == null || recordId.isBlank() ? defaultRecord(actor) : parsePositiveId(recordId, "medical_record_id");
        var data = records.get(record, actor);
        if (java.util.Set.of("completed", "cancelled").contains(data.get("status"))) {
            throw new MaydayApiException("1010", "Hồ sơ đã đóng");
        }
        String filename = Path.of(file.getOriginalFilename() == null ? "image" : file.getOriginalFilename()).getFileName().toString();
        if (filename.length() > 255) filename = filename.substring(filename.length() - 255);
        byte[] contents;
        try {
            contents = file.getBytes();
        } catch (IOException exception) {
            throw new MaydayApiException("1010", "Không thể đọc nội dung tệp hình ảnh");
        }
        String key = "records/" + record + "/" + UUID.randomUUID() + "." + extension(filename);
        storage.put(key, contents, file.getContentType());
        Long id = jdbc.queryForObject("""
                INSERT INTO tepdinhkem (ma_ho_so, ma_tai_khoan, ten_tep_goc, duong_dan_luu_tru, dinh_dang_tep, loai_phuong_tien,
                    dung_luong_byte, phan_loai_muc_dich, mo_ta_tep)
                VALUES (?,?,?,?,?,'image',?,?,?) RETURNING ma_tep_dinh_kem
                """, Long.class, record, actor.getMaTaiKhoan(), filename, key, file.getContentType(), file.getSize(),
                emptyToNull(category), emptyToNull(description));
        jdbc.update("UPDATE tepdinhkem SET duong_dan_url=? WHERE ma_tep_dinh_kem=?", viewPath(String.valueOf(id)), id);
        return find(id, actor);
    }

    @Transactional
    /** DB chung bắt buộc tệp thuộc một hồ sơ: bệnh nhân không chỉ định thì dùng hồ sơ đang mở mới nhất của mình. */
    private long defaultRecord(TaiKhoan actor) {
        List<Long> open = jdbc.queryForList("""
                SELECT ma_ho_so FROM hosobenhan WHERE ma_benh_nhan=? AND trang_thai IN ('pending','in_progress')
                ORDER BY ma_ho_so DESC LIMIT 1
                """, Long.class, actor.getNguoi().getMaNguoi());
        if (open.isEmpty()) throw new MaydayApiException("1002", "Thiếu medical_record_id");
        return open.get(0);
    }

    public List<MaydayAttachmentResponse> uploadBatch(TaiKhoan actor, List<MultipartFile> files, String recordId, String description) {
        var result = new java.util.ArrayList<MaydayAttachmentResponse>();
        for (var file : files) result.add(upload(actor, file, recordId, "clinical_record", description));
        return result;
    }

    public List<MaydayAttachmentResponse> listForRecord(Long id, TaiKhoan actor) {
        records.get(id, actor);
        return jdbc.query(COLUMNS + " WHERE t.ma_ho_so = ? ORDER BY t.thoi_diem_tao DESC, t.ma_tep_dinh_kem DESC",
                (rs, row) -> map(rs), id);
    }

    /** userId là mã tài khoản, khớp user_id trả về khi đăng ký và đăng nhập. Nhân viên chỉ thấy tệp của hồ sơ mình được xem. */
    public List<MaydayAttachmentResponse> listForUser(Long accountId, TaiKhoan actor) {
        boolean own = accountId.equals(actor.getMaTaiKhoan());
        if (!own && !auth.isStaff(actor) && !auth.isAdmin(actor)) {
            throw new MaydayApiException("1009", "Không có quyền xem tệp của người dùng khác");
        }
        Integer exists = jdbc.queryForObject("SELECT count(*) FROM taikhoan WHERE ma_tai_khoan=?", Integer.class, accountId);
        if (exists == null || exists == 0) throw new MaydayApiException("9992", "Không tìm thấy người dùng");
        return jdbc.query(COLUMNS + " WHERE t.ma_tai_khoan = ? ORDER BY t.thoi_diem_tao DESC, t.ma_tep_dinh_kem DESC",
                (rs, row) -> map(rs), accountId).stream()
                .filter(file -> own || auth.isAdmin(actor) || records.canRead(Long.valueOf(file.medicalRecordId()), actor)).toList();
    }

    void attachToRecord(Long id, long recordId, TaiKhoan actor) {
        if (!String.valueOf(recordId).equals(find(id, actor).medicalRecordId())) {
            throw new MaydayApiException("1009", "Tệp không thuộc hồ sơ bệnh án");
        }
    }

    public AttachmentFile file(Long id, TaiKhoan actor) {
        MaydayAttachmentResponse attachment = find(id, actor);
        String key = jdbc.queryForObject("SELECT duong_dan_luu_tru FROM tepdinhkem WHERE ma_tep_dinh_kem = ?", String.class, id);
        return new AttachmentFile(storage.get(key), attachment.fileType());
    }

    @Transactional
    public void delete(Long id, TaiKhoan actor) {
        MaydayAttachmentResponse attachment = find(id, actor);
        if (!auth.isAdmin(actor) && !String.valueOf(actor.getMaTaiKhoan()).equals(attachment.userId())) {
            throw new MaydayApiException("1009", "Không có quyền xóa tệp này");
        }
        // Ảnh tổn thương chỉ là mốc theo dõi của tệp này nên bị gỡ cùng tệp.
        jdbc.update("DELETE FROM anhchuptonthuong WHERE ma_tep_dinh_kem = ?", id);
        String key = jdbc.queryForObject("SELECT duong_dan_luu_tru FROM tepdinhkem WHERE ma_tep_dinh_kem = ?", String.class, id);
        jdbc.update("DELETE FROM tepdinhkem WHERE ma_tep_dinh_kem = ?", id);
        storage.delete(key);
    }

    public MaydayAttachmentResponse find(Long id, TaiKhoan actor) {
        List<MaydayAttachmentResponse> rows = jdbc.query(COLUMNS + " WHERE t.ma_tep_dinh_kem = ?", (rs, row) -> map(rs), id);
        if (rows.isEmpty()) throw new MaydayApiException("9992", "Không tìm thấy tệp đính kèm");
        records.get(Long.valueOf(rows.get(0).medicalRecordId()), actor);
        return rows.get(0);
    }

    private MaydayAttachmentResponse map(java.sql.ResultSet rs) throws java.sql.SQLException {
        String id = String.valueOf(rs.getLong("ma_tep_dinh_kem"));
        Object user = rs.getObject("user_id");
        return new MaydayAttachmentResponse(id, id, user == null ? null : String.valueOf(user), String.valueOf(rs.getLong("ma_ho_so")),
                null, rs.getString("ten_tep_goc"), rs.getString("dinh_dang_tep"), rs.getString("loai_phuong_tien"),
                rs.getString("phan_loai_muc_dich"), rs.getString("mo_ta_tep"), viewPath(id), String.valueOf(rs.getObject("thoi_diem_tao")));
    }

    private void validateFile(MultipartFile file) {
        if (file == null || file.isEmpty()) throw new MaydayApiException("1002", "Thiếu tệp hình ảnh");
        if (file.getSize() > MAX_FILE_SIZE) throw new MaydayApiException("1006", "Tệp vượt quá 10 MB");
        String content = file.getContentType() == null ? "" : file.getContentType().toLowerCase(Locale.ROOT);
        String ext = extension(file.getOriginalFilename());
        if (!List.of("image/png", "image/jpeg", "image/webp").contains(content) ||
                !List.of("png", "jpg", "jpeg", "webp").contains(ext)) {
            throw new MaydayApiException("1003", "Định dạng tệp không được hỗ trợ");
        }
    }

    private String extension(String filename) {
        if (filename == null || !filename.contains(".")) return "";
        return filename.substring(filename.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    }

    private void validateText(String value, int max, String field) {
        if (value != null && (!value.isBlank() && (value.length() > max || value.matches("(?s).*<[^>]+>.*")))) {
            throw new MaydayApiException("1004", field + " không hợp lệ");
        }
    }

    private String emptyToNull(String value) { return value == null || value.isBlank() ? null : value; }

    private long parsePositiveId(String value, String field) {
        if (!value.matches("-?[0-9]{1,18}")) throw new MaydayApiException("1003", field + " sai định dạng");
        long id = Long.parseLong(value);
        if (id <= 0) throw new MaydayApiException("1004", field + " phải lớn hơn 0");
        return id;
    }

    public record AttachmentFile(byte[] bytes, String mediaType) { }

    private String viewPath(String id) {
        return ServletUriComponentsBuilder.fromCurrentContextPath()
                .path("/image-attachments/view/{id}").buildAndExpand(id).toUri().getRawPath();
    }
}
