package io.github.hienpham0344.stayfinder.booking.controller;

import io.github.hienpham0344.stayfinder.booking.service.BookingChangeService;
import io.github.hienpham0344.stayfinder.booking.service.BookingChangeService.*;
import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController @RequiredArgsConstructor
@RequestMapping("/api/bookings/{id}/changes")
@PreAuthorize("hasRole('CUSTOMER')")
public class BookingChangeController {
    private final BookingChangeService service;
    @GetMapping public ApiResponse<Result> current(@PathVariable UUID id) {
        return ApiResponse.success(service.current(id));
    }
    @PostMapping("/quote") public ApiResponse<Result> quote(@PathVariable UUID id,@Valid @RequestBody Selection selection) {
        return ApiResponse.success(service.change(id,selection,false));
    }
    @PostMapping public ApiResponse<Result> change(@PathVariable UUID id,@Valid @RequestBody Selection selection) {
        return ApiResponse.success(service.change(id,selection,true));
    }
}
