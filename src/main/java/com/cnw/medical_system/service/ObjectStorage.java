package com.cnw.medical_system.service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Lưu nội dung tệp: S3-compatible (R2, Supabase Storage, AWS, MinIO) khi có cấu hình, ngược lại thư mục cục bộ.
 * DB chung chỉ giữ metadata (tepdinhkem.duong_dan_luu_tru = khóa đối tượng).
 */
@Component
public class ObjectStorage {
    private static final Logger log = LoggerFactory.getLogger(ObjectStorage.class);
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'");
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final String endpoint;
    private final String bucket;
    private final String region;
    private final String accessKey;
    private final String secretKey;
    private final Path local;

    public ObjectStorage(@Value("${mayday.storage.s3.endpoint:}") String endpoint,
                         @Value("${mayday.storage.s3.bucket:}") String bucket,
                         @Value("${mayday.storage.s3.region:auto}") String region,
                         @Value("${mayday.storage.s3.access-key:}") String accessKey,
                         @Value("${mayday.storage.s3.secret-key:}") String secretKey,
                         @Value("${mayday.storage.path:target/mayday-uploads}") String local) {
        this.endpoint = endpoint.replaceAll("/+$", "");
        this.bucket = bucket;
        this.region = region;
        this.accessKey = accessKey;
        this.secretKey = secretKey;
        this.local = Path.of(local).toAbsolutePath().normalize();
        if (!remote()) log.warn("Chưa cấu hình mayday.storage.s3.*: tệp lưu ở {} (mất khi máy chủ khởi động lại)", this.local);
    }

    public void put(String key, byte[] bytes, String contentType) {
        if (!remote()) {
            write(key, bytes);
            return;
        }
        send("PUT", key, bytes, contentType, 200);
    }

    public byte[] get(String key) {
        if (!remote()) {
            try {
                return Files.readAllBytes(file(key));
            } catch (IOException e) {
                throw new MaydayApiException("9992", "Không tìm thấy nội dung tệp");
            }
        }
        return send("GET", key, new byte[0], null, 200);
    }

    public void delete(String key) {
        if (!remote()) {
            try {
                Files.deleteIfExists(file(key));
            } catch (IOException ignored) {
                // tệp mồ côi được dọn sau
            }
            return;
        }
        try {
            send("DELETE", key, new byte[0], null, 204);
        } catch (MaydayApiException e) {
            log.warn("Không xóa được đối tượng {}: {}", key, e.getMessage());
        }
    }

    private boolean remote() {
        return !endpoint.isBlank() && !bucket.isBlank() && !accessKey.isBlank() && !secretKey.isBlank();
    }

    private void write(String key, byte[] bytes) {
        try {
            Path target = file(key);
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
        } catch (IOException e) {
            throw new MaydayApiException("9999", "Không lưu được tệp");
        }
    }

    private Path file(String key) {
        Path path = local.resolve(key).normalize();
        if (!path.startsWith(local)) throw new MaydayApiException("1004", "Khóa tệp không hợp lệ");
        return path;
    }

    /** Ký AWS Signature V4, kiểu đường dẫn endpoint/bucket/key. */
    private byte[] send(String method, String key, byte[] body, String contentType, int expected) {
        try {
            URI uri = URI.create(endpoint + "/" + bucket + "/" + key);
            String time = ZonedDateTime.now(ZoneOffset.UTC).format(STAMP);
            String day = time.substring(0, 8);
            String payload = hex(sha256(body));
            String host = uri.getPort() > 0 ? uri.getHost() + ":" + uri.getPort() : uri.getHost();
            String headers = "host:" + host + "\nx-amz-content-sha256:" + payload + "\nx-amz-date:" + time + "\n";
            String signed = "host;x-amz-content-sha256;x-amz-date";
            String canonical = method + "\n" + uri.getRawPath() + "\n\n" + headers + "\n" + signed + "\n" + payload;
            String scope = day + "/" + region + "/s3/aws4_request";
            String toSign = "AWS4-HMAC-SHA256\n" + time + "\n" + scope + "\n" + hex(sha256(canonical.getBytes(StandardCharsets.UTF_8)));
            byte[] signing = hmac(hmac(hmac(hmac(("AWS4" + secretKey).getBytes(StandardCharsets.UTF_8), day), region), "s3"), "aws4_request");
            String signature = hex(hmac(signing, toSign));
            HttpRequest.Builder request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(30))
                    .header("x-amz-date", time).header("x-amz-content-sha256", payload)
                    .header("Authorization", "AWS4-HMAC-SHA256 Credential=" + accessKey + "/" + scope
                            + ", SignedHeaders=" + signed + ", Signature=" + signature)
                    .method(method, body.length == 0 ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofByteArray(body));
            if (contentType != null) request.header("Content-Type", contentType);
            HttpResponse<byte[]> response = http.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() == 404) throw new MaydayApiException("9992", "Không tìm thấy nội dung tệp");
            if (response.statusCode() != expected && response.statusCode() / 100 != 2) {
                log.error("Object storage {} {} trả {}", method, key, response.statusCode());
                throw new MaydayApiException("9999", "Dịch vụ lưu trữ tệp không khả dụng");
            }
            return response.body();
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new MaydayApiException("9999", "Dịch vụ lưu trữ tệp không khả dụng");
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] sha256(byte[] value) throws java.security.NoSuchAlgorithmException {
        return MessageDigest.getInstance("SHA-256").digest(value);
    }

    private static byte[] hmac(byte[] key, String value) throws java.security.GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
    }

    private static String hex(byte[] value) {
        return HexFormat.of().formatHex(value);
    }
}
