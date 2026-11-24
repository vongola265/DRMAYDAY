package com.cnw.medical_system.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class RegisterDeviceTokenRequest {
    @NotBlank(message = "Trường fcm_token không được để trống")
    @JsonProperty("fcm_token")
    String fcmToken;

    @JsonProperty("device_type")
    String deviceType;
}
