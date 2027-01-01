package io.github.hienpham0344.stayfinder.partner.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.management.dto.ManagementViews;
import io.github.hienpham0344.stayfinder.partner.service.PartnerApplicationService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/partner-applications")
public class PartnerApplicationController {
    private final PartnerApplicationService service;

    public PartnerApplicationController(PartnerApplicationService service) { this.service = service; }

    @GetMapping("/me")
    public ApiResponse<ManagementViews.Application> mine() { return ApiResponse.success(service.mine()); }
}
