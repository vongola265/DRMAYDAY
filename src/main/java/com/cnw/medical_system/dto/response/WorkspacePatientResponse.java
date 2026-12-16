package com.cnw.medical_system.dto.response;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import java.time.LocalDate;

@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record WorkspacePatientResponse(long id, String fullName, String phone, LocalDate dateOfBirth, String gender,
        String cityAddress, String communeAddress, String hamletAddress, String maHis, String career, String ethnic,
        String healthInsuranceNumber, LocalDate healthInsuranceValidate, String nextOfKinName,
        String nextOfKinAddress, String nextOfKinPhone) {}
