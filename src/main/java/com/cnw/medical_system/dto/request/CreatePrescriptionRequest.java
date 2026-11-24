package com.cnw.medical_system.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CreatePrescriptionRequest {
    @NotNull(message = "Mã hồ sơ bệnh án (medical_record_id) không được để trống")
    @JsonProperty("medical_record_id")
    Long medicalRecordId;

    @JsonProperty("treatment_note")
    String treatmentNote;

    @JsonProperty("stop_next_visit")
    Boolean stopNextVisit;

    @JsonProperty("medicines_to_stop_before_revisit")
    String medicinesToStopBeforeRevisit;

    @Valid
    @NotEmpty(message = "Danh sách thuốc (medicines) không được để trống")
    @JsonProperty("medicines")
    List<PrescriptionItemRequest> medicines;

    @Valid
    @JsonProperty("stop_instructions")
    List<StopMedicationRequest> stopInstructions;
}
