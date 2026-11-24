package com.cnw.medical_system.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@JsonInclude(JsonInclude.Include.NON_NULL)
public class Uas7EligibilityResponse {
    // SLIDE 6 yêu cầu format toàn bộ sang String ("true", "false", "5")
    @JsonProperty("eligible")
    String eligible;

    @JsonProperty("medical_record_id")
    String medicalRecordId;

    @JsonProperty("patient_id")
    String patientId;
}
