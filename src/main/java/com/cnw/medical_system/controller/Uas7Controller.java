package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.request.CreateUas7ScoreRequest;
import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.dto.response.Uas7EligibilityResponse;
import com.cnw.medical_system.dto.response.Uas7ScoreResponse;
import com.cnw.medical_system.service.Uas7Service;
import jakarta.validation.Valid;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/uas7-scores")
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class Uas7Controller {

    Uas7Service uas7Service;

    @GetMapping("/eligibility")
    public ResponseEntity<ApiResponse<Uas7EligibilityResponse>> checkEligibility() {
        return ResponseEntity.ok(ApiResponse.ok(uas7Service.checkEligibility()));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<Uas7ScoreResponse>> createDailyScore(
            @RequestBody @Valid CreateUas7ScoreRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(uas7Service.createDailyScore(request)));
    }

    @GetMapping("/patient/{patient_id}")
    public ResponseEntity<ApiResponse<List<Uas7ScoreResponse>>> getPatientHistory(
            @PathVariable("patient_id") Long patientId) {
        return ResponseEntity.ok(ApiResponse.ok(uas7Service.getUas7History(patientId)));
    }
}
