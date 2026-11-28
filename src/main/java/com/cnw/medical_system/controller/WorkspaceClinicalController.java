package com.cnw.medical_system.controller;

import com.cnw.medical_system.dto.response.ApiResponse;
import com.cnw.medical_system.service.MaydayAuthService;
import com.cnw.medical_system.service.MaydayRecordService;
import com.cnw.medical_system.service.WorkspaceClinicalService;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/workspace/records/{id}")
@RequiredArgsConstructor
public class WorkspaceClinicalController {
    private final MaydayAuthService auth;
    private final MaydayRecordService records;
    private final WorkspaceClinicalService clinical;

    @GetMapping("/clinical")
    public ApiResponse<Map<String, Object>> clinical(@PathVariable long id, @RequestHeader("Authorization") String token) {
        return ApiResponse.success(clinical.read(id, auth.requireAccount(token)));
    }

    @PutMapping("/examination")
    public ApiResponse<Map<String, Object>> examination(@PathVariable long id, @RequestHeader("Authorization") String token,
            @RequestBody Map<String, Object> body) {
        return ApiResponse.success(records.saveExamination(id, auth.requireAccount(token), body));
    }

    @PostMapping("/prescriptions")
    public ApiResponse<Map<String, Long>> prescribe(@PathVariable long id, @RequestHeader("Authorization") String token,
            @RequestBody Map<String, Object> body) {
        return ApiResponse.success(clinical.prescribe(id, auth.requireAccount(token), body));
    }

    @PostMapping("/labs")
    public ApiResponse<Map<String, Long>> addLab(@PathVariable long id, @RequestHeader("Authorization") String token,
            @RequestBody Map<String, Object> body) {
        return ApiResponse.success(clinical.addLab(id, auth.requireAccount(token), body));
    }
}
