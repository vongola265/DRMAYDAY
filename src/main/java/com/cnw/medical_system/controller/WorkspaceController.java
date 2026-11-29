package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.request.CreateWorkspacePatientRequest;
import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.dto.response.WorkspacePatientResponse;
import com.cnw.medical_system.dto.response.WorkspaceVisitResponse;
import com.cnw.medical_system.service.WorkspaceService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RequiredArgsConstructor
@RestController
public class WorkspaceController {
    private final WorkspaceService workspace;

    @GetMapping("/health")
    public ApiResponse<Map<String, String>> health() {
        return ApiResponse.success(Map.of("status", "ok", "engine", "spring-boot"));
    }

    @GetMapping("/session")
    public ApiResponse<Map<String, Object>> session(@RequestHeader("Authorization") String authorization) {
        return ApiResponse.success(workspace.session(authorization));
    }

    @GetMapping("/workspace/organization")
    public ApiResponse<Map<String, Object>> myOrganization(@RequestHeader("Authorization") String authorization) {
        return ApiResponse.success(workspace.myOrganization(authorization));
    }

    @GetMapping("/workspace/patients")
    public ApiResponse<List<Map<String, Object>>> patients(@RequestHeader("Authorization") String authorization,
            @RequestParam(defaultValue = "") String keyword, @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.success(workspace.patients(authorization, keyword, page));
    }

    @GetMapping("/workspace/patients/page")
    public ApiResponse<Map<String, Object>> patientPage(@RequestHeader("Authorization") String authorization,
            @RequestParam(defaultValue = "") String keyword, @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "15") int limit, @RequestParam(required = false) String gender,
            @RequestParam(name = "birth_year_from", required = false) Integer from,
            @RequestParam(name = "birth_year_to", required = false) Integer to,
            @RequestParam(name = "province", required = false) List<String> provinces) {
        return ApiResponse.success(workspace.patientPage(authorization, keyword, page, limit, gender, from, to, provinces));
    }

    @GetMapping("/workspace/patients/filter-options")
    public ApiResponse<Map<String, List<String>>> patientFilterOptions(@RequestHeader("Authorization") String authorization) {
        return ApiResponse.success(Map.of("provinces", workspace.patientProvinces(authorization)));
    }

    @PostMapping("/workspace/patients")
    public ApiResponse<WorkspacePatientResponse> createPatient(@RequestHeader("Authorization") String authorization,
            @Valid @RequestBody CreateWorkspacePatientRequest request) {
        return ApiResponse.success(workspace.createPatient(authorization, request));
    }

    @GetMapping("/workspace/patients/{id}")
    public ApiResponse<WorkspacePatientResponse> patient(@RequestHeader("Authorization") String authorization,
            @PathVariable long id) {
        return ApiResponse.success(workspace.patient(authorization, id));
    }

    @GetMapping("/workspace/patients/{id}/visits")
    public ApiResponse<List<WorkspaceVisitResponse>> visits(@RequestHeader("Authorization") String authorization,
            @PathVariable long id) {
        return ApiResponse.success(workspace.visits(authorization, id));
    }
}
