package io.github.hienpham0344.stayfinder.support;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/support")
@RequiredArgsConstructor
public class SupportController {
    private final SupportService service;

    public enum Kind { HELP, DISPUTE, REVIEW, PROPERTY }
    public enum Status { OPEN, IN_PROGRESS, RESOLVED, REJECTED }
    public record Create(@NotNull Kind kind, @NotBlank @Size(max = 200) String subject,
                         UUID bookingId, UUID targetId, @NotBlank @Size(max = 4000) String body,
                         @Size(max = 2048) String evidenceUrl) {}
    public record Reply(@NotBlank @Size(max = 4000) String body, @Size(max = 2048) String evidenceUrl,
                        Status status) {}
    public record Ticket(UUID id, Kind kind, Status status, String subject, UUID bookingId,
                         UUID targetId, Instant updatedAt) {}
    public record Message(UUID id, boolean admin, String body, String evidenceUrl, Instant createdAt, Status status) {}
    public record Detail(Ticket ticket, List<Message> messages) {}
    public record Contact(String name, String email, String phone) {}

    @GetMapping("/cases")
    public ApiResponse<List<Ticket>> list(@RequestParam(defaultValue = "0") int page) {
        return ApiResponse.success(service.list(page));
    }

    @GetMapping("/cases/{id}")
    public ApiResponse<Detail> detail(@PathVariable UUID id) {
        return ApiResponse.success(service.detail(id));
    }

    @PostMapping("/cases")
    public ApiResponse<Detail> create(@Valid @RequestBody Create request) {
        return ApiResponse.success(service.create(request));
    }

    @PostMapping("/cases/{id}/messages")
    public ApiResponse<Detail> reply(@PathVariable UUID id, @Valid @RequestBody Reply request) {
        return ApiResponse.success(service.reply(id, request));
    }

    @GetMapping("/bookings/{id}/contacts")
    public ApiResponse<List<Contact>> contacts(@PathVariable UUID id) {
        return ApiResponse.success(service.contacts(id));
    }
}
