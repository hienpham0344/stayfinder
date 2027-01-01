package io.github.hienpham0344.stayfinder.booking.controller;

import io.github.hienpham0344.stayfinder.booking.dto.StayViews.*;
import io.github.hienpham0344.stayfinder.booking.service.StayService;
import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api")
public class StayController {
    private final StayService service;

    @GetMapping("/bookings/{id}/cancel-quote")
    public ApiResponse<Quote> quote(@PathVariable UUID id) {
        return ApiResponse.success(service.quote(id));
    }

    @PostMapping("/bookings/{id}/cancel-rooms")
    public ApiResponse<Quote> cancel(@PathVariable UUID id, @Valid @RequestBody Cancel request) {
        return ApiResponse.success(service.cancel(id, request));
    }

    @GetMapping("/partner/bookings/{id}/stay")
    public ApiResponse<Quote> partner(@PathVariable UUID id) {
        return ApiResponse.success(service.partner(id));
    }

    @PostMapping("/partner/bookings/{id}/stay")
    public ApiResponse<Quote> act(@PathVariable UUID id, @Valid @RequestBody Action request) {
        return ApiResponse.success(service.act(id, request));
    }

    @GetMapping("/bookings/stay-events")
    public ApiResponse<List<Notice>> guest(@RequestParam(defaultValue = "0") @Min(0) int page) {
        return ApiResponse.success(service.guestNotices(page));
    }

    @GetMapping("/admin/stay-events")
    public ApiResponse<List<Notice>> admin(@RequestParam(defaultValue = "0") @Min(0) int page) {
        return ApiResponse.success(service.adminNotices(page));
    }
}
