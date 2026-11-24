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
public class LabRequestItemDto {
    @NotBlank(message = "Tên xét nghiệm (test_name) không được để trống")
    @JsonProperty("test_name")
    String testName;

    @JsonProperty("note")
    String note;
}
