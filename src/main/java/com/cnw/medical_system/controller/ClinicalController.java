package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.request.CreateLabRequest;
import com.cnw.medical_system.dto.request.CreatePrescriptionRequest;
import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.dto.response.LabResultResponse;
import com.cnw.medical_system.dto.response.PrescriptionResponse;
import com.cnw.medical_system.service.ClinicalService;
import jakarta.validation.Valid;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class ClinicalController {

    ClinicalService clinicalService;

    @PostMapping("/prescriptions")
    public ResponseEntity<ApiResponse<PrescriptionResponse>> createPrescription(
            @RequestBody @Valid CreatePrescriptionRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(clinicalService.createPrescription(request)));
    }

    @PostMapping("/lab-requests")
    public ResponseEntity<ApiResponse<LabResultResponse>> createLabRequest(
            @RequestBody @Valid CreateLabRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(clinicalService.createLabRequest(request)));
    }

    @GetMapping("/lab-results/{record_id}")
    public ResponseEntity<ApiResponse<List<LabResultResponse>>> getLabResults(
            @PathVariable("record_id") Long recordId) {
        return ResponseEntity.ok(ApiResponse.ok(clinicalService.getLabResultsByRecord(recordId)));
    }
}
