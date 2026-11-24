package com.cnw.medical_system.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class Uas7ScoreResponse {
    @JsonProperty("id")
    String id;

    @JsonProperty("patient_id")
    String patientId;

    @JsonProperty("cycle_id")
    String cycleId;

    @JsonProperty("day_in_cycle")
    String dayInCycle;

    @JsonProperty("score_date")
    String scoreDate;

    @JsonProperty("hss7")
    String hss7;

    @JsonProperty("iss7")
    String iss7;

    @JsonProperty("daily_score")
    String dailyScore;

    @JsonProperty("medication_status")
    String medicationStatus;
}
