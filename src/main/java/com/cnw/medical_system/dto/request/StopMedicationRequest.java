package com.cnw.medical_system.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class StopMedicationRequest {
    @JsonProperty("medicine_name")
    String medicineName;

    @JsonProperty("stop_from_date")
    String stopFromDate; // YYYY-MM-DD

    @JsonProperty("stop_days")
    Integer stopDays;

    @JsonProperty("purpose")
    String purpose; // 'Test huyet thanh tu than' | 'Test kich thich' | 'Khac'

    @JsonProperty("other_purpose_detail")
    String otherPurposeDetail;
}
