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
public class PrescriptionItemRequest {
    @JsonProperty("medicine_code")
    String medicineCode;

    @JsonProperty("medicine_name")
    String medicineName;

    @NotBlank(message = "Liều dùng (dosage) không được để trống")
    @JsonProperty("dosage")
    String dosage;

    @NotBlank(message = "Thời gian dùng (duration) không được để trống")
    @JsonProperty("duration")
    String duration;

    @JsonProperty("treatment_plan_code")
    String treatmentPlanCode;
}
