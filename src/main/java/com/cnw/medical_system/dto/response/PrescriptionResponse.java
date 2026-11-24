package com.cnw.medical_system.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class PrescriptionResponse {
    @JsonProperty("prescription_id")
    Long prescriptionId;

    @JsonProperty("medical_record_id")
    Long medicalRecordId;

    @JsonProperty("prescribed_date")
    String prescribedDate;

    @JsonProperty("status")
    String status;

    @JsonProperty("treatment_note")
    String treatmentNote;

    @JsonProperty("medicines")
    List<PrescriptionItemResponse> medicines;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    @FieldDefaults(level = AccessLevel.PRIVATE)
    public static class PrescriptionItemResponse {
        @JsonProperty("item_id")
        Long itemId;

        @JsonProperty("medicine_code")
        String medicineCode;

        @JsonProperty("medicine_name")
        String medicineName;

        @JsonProperty("dosage")
        String dosage;

        @JsonProperty("duration")
        String duration;
    }
}
