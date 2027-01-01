package io.github.hienpham0344.stayfinder.notification;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class InboxController {
    private final Inbox inbox;

    @GetMapping
    public ApiResponse<List<Inbox.Notice>> list(@RequestParam(defaultValue="0") @Min(0) int page) {
        return ApiResponse.success(inbox.list(page));
    }

    @PostMapping("/{id}/read")
    public ApiResponse<Boolean> read(@PathVariable UUID id) {
        return ApiResponse.success(inbox.markRead(id));
    }
}
