package io.github.hienpham0344.stayfinder.partner.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.partner.dto.Intake.*;
import io.github.hienpham0344.stayfinder.partner.service.IntakeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController @RequiredArgsConstructor
public class IntakeController {
    private final IntakeService service;

    @PostMapping("/api/intake/submit")
    public ApiResponse<Receipt> submit(@Valid @RequestBody Form form) {
        return ApiResponse.success(service.submit(form));
    }

    @PostMapping("/api/intake/status")
    public ApiResponse<Receipt> status(@Valid @RequestBody Action action) {
        return ApiResponse.success(service.status(action));
    }

    @PostMapping("/api/intake/activate")
    public ApiResponse<Boolean> activate(@Valid @RequestBody Action action) {
        service.activate(action);
        return ApiResponse.success(true);
    }

    @PostMapping("/api/intake/resend")
    public ApiResponse<Boolean> resend(@Valid @RequestBody Resend request) {
        service.resend(request);
        return ApiResponse.success(true);
    }

    @GetMapping("/api/admin/intake/{id}/proof")
    public ApiResponse<Proof> proof(@PathVariable UUID id) {
        return ApiResponse.success(service.proof(id));
    }

    @PostMapping("/api/admin/intake/{id}/decision")
    public ApiResponse<Boolean> decide(@PathVariable UUID id, @Valid @RequestBody Decision decision) {
        service.decide(id, decision);
        return ApiResponse.success(true);
    }
}
