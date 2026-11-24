package com.cnw.medical_system.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import lombok.experimental.FieldDefaults;
import java.math.BigDecimal;
import java.util.Map;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@JsonInclude(JsonInclude.Include.NON_NULL)
public class LabResultResponse {
    @JsonProperty("lab_id")
    Long labId;

    @JsonProperty("visit_id")
    Long visitId;

    @JsonProperty("record_type")
    String recordType;

    @JsonProperty("wbc")
    BigDecimal wbc;

    @JsonProperty("crp")
    BigDecimal crp;

    @JsonProperty("total_ige")
    BigDecimal totalIge;

    @JsonProperty("other_tests")
    String otherTests;

    @JsonProperty("note")
    String note;

    @JsonProperty("performed_at")
    String performedAt;

    @JsonProperty("subtype_details")
    Map<String, Object> subtypeDetails;
}
