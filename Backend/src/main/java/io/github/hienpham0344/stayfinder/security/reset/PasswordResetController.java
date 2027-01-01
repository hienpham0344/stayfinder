package io.github.hienpham0344.stayfinder.security.reset;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class PasswordResetController {
    private final PasswordResetService service;

    public record Request(@NotBlank @Email @Size(max = 255) String email) {}
    public record Confirm(@NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{43}") String token,
                          @NotBlank @Size(min = 8, max = 72) String password) {}

    @PostMapping("/forgot-password")
    public ApiResponse<Boolean> request(@Valid @RequestBody Request request) {
        service.request(request.email());
        return ApiResponse.success(true);
    }

    @PostMapping("/reset-password")
    public ApiResponse<Boolean> confirm(@Valid @RequestBody Confirm request) {
        service.confirm(request.token(), request.password());
        return ApiResponse.success(true);
    }
}
