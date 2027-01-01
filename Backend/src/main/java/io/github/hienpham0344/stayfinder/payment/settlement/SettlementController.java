package io.github.hienpham0344.stayfinder.payment.settlement;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
public class SettlementController {
    private final SettlementService service;

    public SettlementController(SettlementService service) {
        this.service = service;
    }

    @GetMapping("/api/admin/settlements")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<List<SettlementView>> list(@RequestParam String month) {
        return ApiResponse.success(service.monthly(month, null));
    }

    @GetMapping("/api/partner/settlements")
    @PreAuthorize("hasRole('PARTNER')")
    public ApiResponse<List<SettlementView>> mine(@RequestParam String month) {
        return ApiResponse.success(service.monthly(month, CurrentUser.require().id()));
    }

    @PostMapping("/api/admin/settlements/{partnerId}/payout")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<SettlementView> payout(@PathVariable UUID partnerId, @RequestParam String month,
                                              @Valid @RequestBody PayoutRequest request) {
        return ApiResponse.success(service.record(month, partnerId, CurrentUser.require().id(), request));
    }
}
