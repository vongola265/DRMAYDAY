package com.cnw.medical_system.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class NotificationResponse {
    @JsonProperty("id")
    String id;

    @JsonProperty("title")
    String title;

    @JsonProperty("body")
    String body;

    @JsonProperty("type")
    String type;

    @JsonProperty("reference_id")
    String referenceId;

    @JsonProperty("is_read")
    String isRead; // SLIDE 10: trả về chuỗi "1" hoặc "0" / "true" hoặc "false"

    @JsonProperty("created_at")
    String createdAt;
}
