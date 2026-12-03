package io.github.hienpham0344.stayfinder.partner.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.promotion.dto.PromotionDtos;
import io.github.hienpham0344.stayfinder.promotion.service.PartnerPromotionService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/partner/promotions")
@PreAuthorize("hasRole('PARTNER')")
public class PartnerPromotionController {
    private final PartnerPromotionService service;
    public PartnerPromotionController(PartnerPromotionService service) { this.service = service; }
    @GetMapping
    public ApiResponse<Page<PromotionDtos.View>> list(@RequestParam(required = false) UUID accommodationId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(service.list(accommodationId, page, size));
    }
    @PostMapping
    public ApiResponse<PromotionDtos.View> create(@Valid @RequestBody PromotionDtos.Create request) {
        return ApiResponse.success(service.create(request));
    }
    @PostMapping("/{id}/status")
    public ApiResponse<PromotionDtos.View> status(@PathVariable UUID id, @Valid @RequestBody PromotionDtos.ChangeStatus request) {
        return ApiResponse.success(service.status(id, request));
    }
}
