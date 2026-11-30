package com.cnw.medical_system.dto.response;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import java.time.LocalDate;

@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record WorkspaceVisitResponse(Long visitId, long medicalRecordId, int visitNumber, LocalDate visitDate,
        String recordType, long doctorId, String doctorName, String summary, String instructions,
        String diagnosis, LocalDate followUpDate) {}
