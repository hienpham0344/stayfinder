package io.github.hienpham0344.stayfinder.pricecomparison.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceComparisonResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceComparisonService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.UUID;

@Validated
@RestController
@RequestMapping("/api/accommodations/{accommodationId}/price-comparison")
public class PriceComparisonController {
    private final PriceComparisonService priceComparisonService;

    public PriceComparisonController(PriceComparisonService priceComparisonService) {
        this.priceComparisonService = priceComparisonService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<PriceComparisonResponse>> compare(
            @PathVariable UUID accommodationId,
            @RequestParam UUID roomId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
            @RequestParam(defaultValue = "1") @Min(1) @Max(20) int rooms,
            @RequestParam(defaultValue = "1") @Min(1) @Max(100) int guests) {
        return ResponseEntity.ok(ApiResponse.success(priceComparisonService.compare(
                accommodationId, roomId, checkIn, checkOut, rooms, guests)));
    }
}
