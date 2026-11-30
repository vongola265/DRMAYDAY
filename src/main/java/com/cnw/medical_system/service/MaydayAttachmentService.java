package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.response.MaydayAttachmentResponse;
import com.cnw.medical_system.entity.TaiKhoan;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Statement;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MaydayAttachmentService {
    private static final long MAX_FILE_SIZE = 10L * 1024 * 1024;
    private final JdbcTemplate jdbc;
    private final MaydayAuthService auth;
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private MaydayRecordService records;
    private final Environment environment;
    private final MasterDataStore catalog;

    @Value("${mayday.storage.path:target/mayday-uploads}")
    private String storageDirectory;

    @Transactional
    public MaydayAttachmentResponse upload(TaiKhoan actor, MultipartFile file, String recordId,
                                           String questionId, String category, String description,
                                           String requestedMediaType, String userId) {
        validateFile(file);
        if (requestedMediaType != null && !requestedMediaType.isBlank() && !"image".equalsIgnoreCase(requestedMediaType)) {
            throw new MaydayApiException("1004", "media_type không hợp lệ");
        }
        if (storageFailureEnabled()) {
            throw new MaydayApiException("1007", "Dịch vụ lưu trữ tệp hiện không khả dụng");
        }
        validateText(category, 50, "category");
        validateText(description, 255, "description");
        Long medicalRecordId = recordId == null || recordId.isBlank() ? null : parsePositiveId(recordId, "medical_record_id");
        if (medicalRecordId != null) {
            var record = records.get(medicalRecordId, actor);
            if (java.util.Set.of("completed", "cancelled", "done").contains(record.get("status"))) {
                throw new MaydayApiException("1010", "Hồ sơ đã đóng");
            }
        }
        Long parsedQuestionId = questionId == null || questionId.isBlank() ? null : parsePositiveId(questionId, "question_id");
        if (parsedQuestionId != null && questionIsKnown(parsedQuestionId) == Boolean.FALSE) {
            throw new MaydayApiException("9992", "Không tìm thấy câu hỏi");
        }

        String filename = Path.of(file.getOriginalFilename() == null ? "image" : file.getOriginalFilename())
                .getFileName().toString();
        String contentType = file.getContentType();
        byte[] contents;
        try {
            contents = file.getBytes();
        } catch (IOException exception) {
            throw new MaydayApiException("1010", "Không thể đọc nội dung tệp hình ảnh");
        }
        String storageReference = "postgres:" + UUID.randomUUID();
        KeyHolder keys = new GeneratedKeyHolder();
        String sql = "INSERT INTO tepdinhkem (ma_ho_so, ma_tai_khoan, ma_cau_hoi, ten_tep_goc, " +
                "duong_dan_luu_tru, duong_dan_url, dinh_dang_tep, loai_phuong_tien, dung_luong_byte, " +
                "phan_loai_muc_dich, mo_ta_tep, noi_dung_tep) VALUES (?, ?, ?, ?, ?, ?, ?, 'image', ?, ?, ?, ?)";
        jdbc.update(connection -> {
            var statement = connection.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            if (medicalRecordId == null) statement.setNull(1, java.sql.Types.BIGINT); else statement.setLong(1, medicalRecordId);
            statement.setLong(2, actor.getMaTaiKhoan());
            if (parsedQuestionId == null) statement.setNull(3, java.sql.Types.BIGINT); else statement.setLong(3, parsedQuestionId);
            statement.setString(4, filename);
            statement.setString(5, storageReference);
            statement.setString(6, "pending");
            statement.setString(7, contentType);
            statement.setLong(8, file.getSize());
            statement.setString(9, emptyToNull(category));
            statement.setString(10, emptyToNull(description));
            statement.setBytes(11, contents);
            return statement;
        }, keys);
        Number key = keys.getKeys() == null ? null : (Number) keys.getKeys().get("ma_tep_dinh_kem");
        if (key == null) throw new MaydayApiException("1010", "Không tạo được metadata tệp");
        long id = key.longValue();
        String fileUrl = viewPath(String.valueOf(id));
        jdbc.update("UPDATE tepdinhkem SET duong_dan_url = ? WHERE ma_tep_dinh_kem = ?", fileUrl, id);
        return find(id, actor);
    }

    @Transactional
    public List<MaydayAttachmentResponse> uploadBatch(TaiKhoan actor, List<MultipartFile> files,
                                                       String recordId, String description) {
        var result = new java.util.ArrayList<MaydayAttachmentResponse>();
        for (var file : files) result.add(upload(actor, file, recordId, null,
                recordId == null ? null : "clinical_record", description, "image", null));
        return result;
    }

    public List<MaydayAttachmentResponse> listForRecord(Long id, TaiKhoan actor) {
        records.get(id, actor);
        return list("t.ma_ho_so", id, actor);
    }

    public List<MaydayAttachmentResponse> listForUser(Long personId, TaiKhoan actor) {
        if (jdbc.queryForObject("SELECT count(*) FROM nguoi WHERE ma_nguoi = ?", Integer.class, personId) == 0) {
            throw new MaydayApiException("9992", "Không tìm thấy người dùng");
        }
        if (!personId.equals(actor.getNguoi().getMaNguoi())) {
            throw new MaydayApiException("1009", "Không có quyền xem tệp của người dùng khác");
        }
        return list("p.ma_nguoi", personId, actor);
    }

    private List<MaydayAttachmentResponse> list(String column, Long id, TaiKhoan actor) {
        return jdbc.query("""
                SELECT ma_tep_dinh_kem, ma_ho_so, ma_cau_hoi, ten_tep_goc, dinh_dang_tep, loai_phuong_tien,
                       phan_loai_muc_dich, mo_ta_tep, duong_dan_url, t.thoi_diem_tao, p.ma_nguoi AS user_id
                FROM tepdinhkem t JOIN taikhoan a ON a.ma_tai_khoan = t.ma_tai_khoan
                JOIN nguoi p ON p.ma_nguoi = a.ma_nguoi
                WHERE %s = ? ORDER BY t.thoi_diem_tao DESC, t.ma_tep_dinh_kem DESC
                """.formatted(column), (rs, row) -> mapAttachment(rs.getLong("ma_tep_dinh_kem"), rs.getObject("user_id"),
                rs.getObject("ma_ho_so"), longOrNull(rs.getObject("ma_cau_hoi")), rs.getString("ten_tep_goc"),
                rs.getString("dinh_dang_tep"), rs.getString("loai_phuong_tien"),
                rs.getString("phan_loai_muc_dich"), rs.getString("mo_ta_tep"), rs.getString("duong_dan_url"),
                rs.getObject("thoi_diem_tao")), id).stream()
                .filter(file -> file.medicalRecordId() == null || records.canRead(Long.valueOf(file.medicalRecordId()), actor))
                .toList();
    }

    void attachToRecord(Long id, long recordId, TaiKhoan actor) {
        var file = find(id, actor);
        if (file.medicalRecordId() == null) {
            jdbc.update("UPDATE tepdinhkem SET ma_ho_so=? WHERE ma_tep_dinh_kem=? AND ma_ho_so IS NULL", recordId, id);
            file = find(id, actor);
        }
        if (!String.valueOf(recordId).equals(file.medicalRecordId())) {
            throw new MaydayApiException("1009", "Tệp không thuộc hồ sơ bệnh án");
        }
    }

    public AttachmentFile file(Long id, TaiKhoan actor) {
        MaydayAttachmentResponse attachment = find(id, actor);
        byte[] storedBytes = jdbc.queryForObject(
                "SELECT noi_dung_tep FROM tepdinhkem WHERE ma_tep_dinh_kem = ?", byte[].class, id);
        if (storedBytes != null) return new AttachmentFile(storedBytes, attachment.fileType());
        String storedPath = jdbc.queryForObject("SELECT duong_dan_luu_tru FROM tepdinhkem WHERE ma_tep_dinh_kem = ?", String.class, id);
        try {
            Path path = Path.of(storedPath).toAbsolutePath().normalize();
            if (!path.startsWith(Path.of(storageDirectory).toAbsolutePath().normalize()) || !Files.isRegularFile(path)) {
                throw new MaydayApiException("9992", "Không tìm thấy nội dung tệp");
            }
            return new AttachmentFile(Files.readAllBytes(path), attachment.fileType());
        } catch (IOException exception) {
            throw new MaydayApiException("9992", "Không tìm thấy nội dung tệp");
        }
    }

    @Transactional
    public void delete(Long id, TaiKhoan actor) {
        MaydayAttachmentResponse attachment = find(id, actor);
        Long ownerId = Long.valueOf(attachment.userId());
        if (!auth.isAdmin(actor) && !ownerId.equals(actor.getNguoi().getMaNguoi())) {
            throw new MaydayApiException("1009", "Không có quyền xóa tệp này");
        }
        Integer references = jdbc.queryForObject("SELECT (SELECT count(*) FROM anhchuptonthuong WHERE ma_tep_dinh_kem = ?) + " +
                "(SELECT count(*) FROM mayday_answer_images WHERE attachment_id = ?)", Integer.class, id, id);
        if (references != null && references > 0) throw new MaydayApiException("1009", "Tệp đang được sử dụng");
        String path = jdbc.queryForObject("SELECT duong_dan_luu_tru FROM tepdinhkem WHERE ma_tep_dinh_kem = ?", String.class, id);
        jdbc.update("DELETE FROM tepdinhkem WHERE ma_tep_dinh_kem = ?", id);
        if (path != null && !path.startsWith("postgres:")) {
            Path legacyFile = Path.of(path).toAbsolutePath().normalize();
            if (legacyFile.startsWith(Path.of(storageDirectory).toAbsolutePath().normalize())) {
                try { Files.deleteIfExists(legacyFile); } catch (IOException ignored) { }
            }
        }
    }

    public MaydayAttachmentResponse find(Long id, TaiKhoan actor) {
        List<MaydayAttachmentResponse> rows = jdbc.query("""
                SELECT ma_tep_dinh_kem, ma_ho_so, ma_cau_hoi, ten_tep_goc, dinh_dang_tep, loai_phuong_tien,
                       phan_loai_muc_dich, mo_ta_tep, duong_dan_url, t.thoi_diem_tao, p.ma_nguoi AS user_id
                FROM tepdinhkem t LEFT JOIN taikhoan a ON a.ma_tai_khoan = t.ma_tai_khoan
                LEFT JOIN nguoi p ON p.ma_nguoi = a.ma_nguoi
                WHERE t.ma_tep_dinh_kem = ?
                """, (rs, row) -> mapAttachment(rs.getLong("ma_tep_dinh_kem"), rs.getObject("user_id"),
                rs.getObject("ma_ho_so"), longOrNull(rs.getObject("ma_cau_hoi")), rs.getString("ten_tep_goc"),
                rs.getString("dinh_dang_tep"), rs.getString("loai_phuong_tien"),
                rs.getString("phan_loai_muc_dich"), rs.getString("mo_ta_tep"), rs.getString("duong_dan_url"),
                rs.getObject("thoi_diem_tao")), id);
        if (rows.isEmpty()) throw new MaydayApiException("9992", "Không tìm thấy tệp đính kèm");
        MaydayAttachmentResponse result = rows.get(0);
        if (result.medicalRecordId() != null) {
            records.get(Long.valueOf(result.medicalRecordId()), actor);
        } else if (!String.valueOf(actor.getNguoi().getMaNguoi()).equals(result.userId())) {
            throw new MaydayApiException("1009", "Không có quyền truy cập tệp");
        }
        return result;
    }

    private MaydayAttachmentResponse mapAttachment(Object id, Object userId, Object recordId, Long questionId,
                                                   String name, String type, String media, String category,
                                                   String description, String url, Object createdAt) {
        String idText = String.valueOf(id);
        return new MaydayAttachmentResponse(idText, idText, userId == null ? null : String.valueOf(userId),
                recordId == null ? null : String.valueOf(recordId), questionId == null ? null : questionId.toString(),
                name, type, media, category, description, url == null || "pending".equals(url) ? viewPath(idText) : url,
                String.valueOf(createdAt));
    }

    private Long longOrNull(Object value) {
        return value == null ? null : ((Number) value).longValue();
    }

    private boolean storageFailureEnabled() {
        if (!testFixturesEnabled()) return false;
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT COALESCE((SELECT enabled FROM mayday_test_hooks WHERE hook_name='minio_failure'),FALSE)", Boolean.class));
    }

    private Boolean questionIsKnown(Long questionId) {
        if (testFixturesEnabled() && Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM mayday_test_questions WHERE question_id = ?)", Boolean.class, questionId))) {
            return true;
        }
        for (var template : catalog.list("templates")) {
            for (var section : template.path("sections")) {
                for (var question : section.path("questions")) {
                    if (questionId.toString().equals(question.path("question_id").asText())
                            || questionId.toString().equals(question.path("answer_question_id").asText())) return true;
                }
            }
        }
        return false;
    }

    private boolean testFixturesEnabled() {
        return environment.getProperty("mayday.test.fixtures.enabled", Boolean.class, false);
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
        if (!value.matches("-?[0-9]+")) throw new MaydayApiException("1003", field + " sai định dạng");
        try {
            long id = Long.parseLong(value);
            if (id <= 0) throw new MaydayApiException("1004", field + " phải lớn hơn 0");
            return id;
        } catch (NumberFormatException exception) {
            throw new MaydayApiException("1004", field + " vượt giới hạn");
        }
    }

    public record AttachmentFile(byte[] bytes, String mediaType) { }
    private String viewPath(String id) {
        return ServletUriComponentsBuilder.fromCurrentContextPath()
                .path("/image-attachments/view/{id}").buildAndExpand(id).toUri().getRawPath();
    }

}
