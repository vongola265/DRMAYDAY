package com.cnw.medical_system.exception;

import java.util.Locale;
import java.util.Set;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.cnw.medical_system.dto.response.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;

@RestControllerAdvice
public class ApiExceptionHandler {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(ApiExceptionHandler.class);

    private static final Set<String> MISSING_CODES = Set.of("NotBlank", "NotNull", "NotEmpty");

    @ExceptionHandler(ApiContractException.class)
    public ResponseEntity<ApiResponse<Void>> contract(ApiContractException e) {
        return ResponseEntity.status(e.getStatus()).body(new ApiResponse<>(e.getCode(), e.getMessage(), null));
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiResponse<Void>> notFound(ResourceNotFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ApiResponse<>("9992", e.getMessage(), null));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ApiResponse<Void>> noRoute(NoResourceFoundException e, HttpServletRequest request) {
        String path = request.getRequestURI();
        if (path.toLowerCase(Locale.ROOT).contains("%20") || path.chars().anyMatch(Character::isWhitespace)) {
            return ResponseEntity.badRequest().body(new ApiResponse<>("1004", "Đường dẫn không hợp lệ", null));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ApiResponse<>("9992", "Không tìm thấy dữ liệu", null));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> malformed(HttpMessageNotReadableException e) {
        String msg = e.getMessage() != null ? e.getMessage() : "";
        if (msg.contains("Required request body is missing")) {
            return ResponseEntity.badRequest().body(new ApiResponse<>("1002", "Thiếu nội dung yêu cầu", null));
        }
        Throwable cause = e.getCause();
        while (cause != null) {
            if (cause instanceof java.time.format.DateTimeParseException) {
                return ResponseEntity.badRequest()
                        .body(new ApiResponse<>("1004", "Định dạng ngày tháng không hợp lệ", null));
            }
            cause = cause.getCause();
        }
        return ResponseEntity.badRequest().body(new ApiResponse<>("1003", "JSON hoặc kiểu dữ liệu không hợp lệ", null));
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResponse<Void>> oversizedUpload() {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(new ApiResponse<>("1006", "Tệp vượt quá giới hạn cho phép", null));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiResponse<Void>> unsupported(HttpMediaTypeNotSupportedException e) {
        return ResponseEntity.badRequest().body(new ApiResponse<>("1003", "Content-Type không được hỗ trợ", null));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiResponse<Void>> typeMismatch(MethodArgumentTypeMismatchException e) {
        String value = e.getValue() == null ? "" : e.getValue().toString();
        String code = value.matches("-?\\d+") ? "1004" : "1003";
        return ResponseEntity.badRequest().body(new ApiResponse<>(code, "Tham số không hợp lệ", null));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Void>> invalid(MethodArgumentNotValidException e) {
        var errors = e.getBindingResult().getFieldErrors();
        if (errors.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse<>("1004", "Dữ liệu không hợp lệ", null));
        }
        // Nếu giá trị gửi lên là null hoặc "" (rỗng) và vi phạm
        // NotBlank/NotNull/NotEmpty -> 1002
        // Nếu giá trị là khoảng trắng " " -> 1004
        FieldError missingError = errors.stream()
                .filter(err -> err.getCode() != null && MISSING_CODES.contains(err.getCode()))
                .filter(err -> err.getRejectedValue() == null || "".equals(err.getRejectedValue()))
                .findFirst()
                .orElse(null);
        if (missingError != null) {
            if (missingError.getField().contains("[")) {
                return ResponseEntity.badRequest().body(new ApiResponse<>("1003", "Phần tử không được null", null));
            }
            String message = missingError.getDefaultMessage() != null ? missingError.getDefaultMessage()
                    : missingError.getField() + " không được để trống";
            return ResponseEntity.badRequest().body(new ApiResponse<>("1002", message, null));
        }
        FieldError error = errors.get(0);
        String message = error.getDefaultMessage() != null ? error.getDefaultMessage()
                : error.getField() + " không hợp lệ";
        return ResponseEntity.badRequest().body(new ApiResponse<>("1004", message, null));
    }

    @ExceptionHandler(com.cnw.medical_system.service.MaydayApiException.class)
    public ResponseEntity<ApiResponse<Void>> mayday(com.cnw.medical_system.service.MaydayApiException e) {
        return ResponseEntity.status(statusOf(e.getCode())).body(new ApiResponse<>(e.getCode(), e.getMessage(), null));
    }

    /** Lỗi do ràng buộc, trigger hoặc hàm của DB chung: giữ thông điệp tiếng Việt của DB khi có. */
    @ExceptionHandler(org.springframework.dao.DataAccessException.class)
    public ResponseEntity<ApiResponse<Void>> database(org.springframework.dao.DataAccessException e) {
        java.sql.SQLException sql = null;
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof java.sql.SQLException found) { sql = found; break; }
        }
        String state = sql == null ? "" : String.valueOf(sql.getSQLState());
        String detail = sql == null ? null : databaseMessage(sql);
        return switch (state) {
            case "42501" -> body(HttpStatus.FORBIDDEN, "1009", detail == null ? "Không có quyền thực hiện thao tác" : detail);
            case "23505" -> body(HttpStatus.CONFLICT, "9996", "Dữ liệu đã tồn tại");
            case "23503" -> body(HttpStatus.CONFLICT, "1010", "Dữ liệu đang được tham chiếu hoặc tham chiếu không tồn tại");
            case "23514", "23502", "22P02", "22007", "22008", "22003" ->
                    body(HttpStatus.BAD_REQUEST, "1004", "Dữ liệu không hợp lệ");
            case "P0001" -> body(HttpStatus.CONFLICT, "1010", detail == null ? "Thao tác không hợp lệ" : detail);
            default -> {
                log.error("Database failure", e);
                yield body(HttpStatus.INTERNAL_SERVER_ERROR, "9999", "Lỗi cơ sở dữ liệu");
            }
        };
    }

    private static String databaseMessage(java.sql.SQLException sql) {
        if (sql instanceof org.postgresql.util.PSQLException pg && pg.getServerErrorMessage() != null) {
            return pg.getServerErrorMessage().getMessage();
        }
        return null;
    }

    private static ResponseEntity<ApiResponse<Void>> body(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).body(new ApiResponse<>(code, message, null));
    }

    public static HttpStatus statusOf(String code) {
        return switch (code) {
            case "9992" -> HttpStatus.NOT_FOUND;
            case "1009" -> HttpStatus.FORBIDDEN;
            case "9998", "9995" -> HttpStatus.UNAUTHORIZED;
            case "1010", "9996" -> HttpStatus.CONFLICT;
            case "1006" -> HttpStatus.PAYLOAD_TOO_LARGE;
            case "9999" -> HttpStatus.SERVICE_UNAVAILABLE;
            default -> HttpStatus.BAD_REQUEST;
        };
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiResponse<Void>> badRequest(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(new ApiResponse<>("1004", e.getMessage(), null));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ApiResponse<Void>> conflict(IllegalStateException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiResponse<>("1010", e.getMessage(), null));
    }

    // Bắt các lỗi nghiệp vụ đang ném RuntimeException trong Service
    @ExceptionHandler(RuntimeException.class)
    public ResponseEntity<ApiResponse<Void>> handleBusinessRuntime(RuntimeException e) {
        String msg = e.getMessage() != null ? e.getMessage() : "Lỗi xử lý nghiệp vụ";
        String lower = msg.toLowerCase(Locale.ROOT);

        if (lower.contains("không có quyền") || lower.contains("bị khóa") || lower.contains("tự khóa")
                || lower.contains("tự xóa") || lower.contains("duy nhất") || lower.contains("thu hồi quyền")
                || lower.contains("tự thay đổi")) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ApiResponse<>("1009", msg, null));
        }
        if (lower.contains("không tồn tại") || lower.contains("không tìm thấy")
                || lower.contains("chưa được đăng ký") || lower.contains("chưa được gán")) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ApiResponse<>("9992", msg, null));
        }
        if (lower.contains("đã tồn tại") || lower.contains("đã được sử dụng") || lower.contains("trùng với vai trò")) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiResponse<>("9996", msg, null));
        }
        if (lower.contains("mật khẩu") && (lower.contains("không chính xác") || lower.contains("sai"))) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(new ApiResponse<>("9995", msg, null));
        }
        if (lower.contains("không được để trống")) {
            return ResponseEntity.badRequest().body(new ApiResponse<>("1002", msg, null));
        }

        return ResponseEntity.badRequest().body(new ApiResponse<>("1004", msg, null));
    }
}
