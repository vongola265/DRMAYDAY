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
public class CreateLabRequest {
    @NotNull(message = "Mã hồ sơ bệnh án (medical_record_id) không được để trống")
    @JsonProperty("medical_record_id")
    Long medicalRecordId;

    @JsonProperty("visit_id")
    Long visitId;

    @JsonProperty("general_note")
    String generalNote;

    @Valid
    @NotEmpty(message = "Danh sách chỉ định xét nghiệm (items) không được để trống")
    @JsonProperty("items")
    List<LabRequestItemDto> items;
}
