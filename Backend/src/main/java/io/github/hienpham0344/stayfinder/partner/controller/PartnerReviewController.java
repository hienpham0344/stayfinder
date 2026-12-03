package io.github.hienpham0344.stayfinder.partner.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.review.dto.PartnerReviewDtos;
import io.github.hienpham0344.stayfinder.review.service.PartnerReviewService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/partner/reviews")
@PreAuthorize("hasRole('PARTNER')")
public class PartnerReviewController {
    private final PartnerReviewService service;

    public PartnerReviewController(PartnerReviewService service) { this.service = service; }

    @GetMapping
    public ApiResponse<Page<PartnerReviewDtos.ReviewView>> list(@RequestParam(required = false) UUID accommodationId,
            @RequestParam(required = false) Integer rating, @RequestParam(required = false) Boolean replied,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(service.list(accommodationId, rating, replied, page, size));
    }

    @GetMapping("/statistics")
    public ApiResponse<PartnerReviewDtos.Statistics> statistics(@RequestParam(required = false) UUID accommodationId) {
        return ApiResponse.success(service.statistics(accommodationId));
    }

    @PutMapping("/{id}/reply")
    public ApiResponse<PartnerReviewDtos.ReviewView> reply(@PathVariable UUID id,
            @Valid @RequestBody PartnerReviewDtos.ReplyRequest request) {
        return ApiResponse.success(service.reply(id, request));
    }
}
