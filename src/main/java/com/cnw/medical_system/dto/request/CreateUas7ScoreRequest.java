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
public class CreateUas7ScoreRequest {
    @NotBlank(message = "Ngày chấm điểm (score_date) không được để trống")
    @JsonProperty("score_date")
    String scoreDate; // YYYY-MM-DD

    @NotBlank(message = "Điểm sẩn phù (hss7) không được để trống")
    @JsonProperty("hss7")
    String hss7; // "0".."3" (SLIDE 6 nhận string)

    @NotBlank(message = "Điểm ngứa (iss7) không được để trống")
    @JsonProperty("iss7")
    String iss7; // "0".."3"

    @JsonProperty("medication_status")
    String medicationStatus; // KHONG_DUNG_THUOC | DUNG_THUOC_DEU | DUNG_THUOC_KHONG_DEU

    @JsonProperty("medical_record_id")
    String medicalRecordId;
}
