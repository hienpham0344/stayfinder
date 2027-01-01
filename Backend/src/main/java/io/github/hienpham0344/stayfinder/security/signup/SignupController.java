package io.github.hienpham0344.stayfinder.security.signup;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.security.RegisterRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class SignupController {
    private final SignupService service;
    public record Resend(@NotBlank @Email @Size(max=254) String email) {}
    public record Confirm(@NotBlank @Pattern(regexp="[A-Za-z0-9_-]{43}") String token,
                          @NotBlank @Size(min=8,max=72) String password) {}

    @PostMapping("/register")
    public ApiResponse<Boolean> register(@Valid @RequestBody RegisterRequest request) {
        service.start(request);
        return ApiResponse.success(true);
    }

    @PostMapping("/resend-verification")
    public ApiResponse<Boolean> resend(@Valid @RequestBody Resend request) {
        service.resend(request.email());
        return ApiResponse.success(true);
    }

    @PostMapping("/verify-email")
    public ApiResponse<Boolean> confirm(@Valid @RequestBody Confirm request) {
        service.confirm(request.token(), request.password());
        return ApiResponse.success(true);
    }
}
