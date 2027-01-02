package io.github.hienpham0344.stayfinder.admin.controller;

import io.github.hienpham0344.stayfinder.admin.service.AdminAccountService;
import io.github.hienpham0344.stayfinder.admin.service.AdminModerationService;
import io.github.hienpham0344.stayfinder.common.enums.*;
import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.management.dto.ManagementRequests;
import io.github.hienpham0344.stayfinder.management.dto.ManagementViews;
import io.github.hienpham0344.stayfinder.management.service.OperationsQueryService;
import io.github.hienpham0344.stayfinder.partner.entity.PartnerApplication;
import io.github.hienpham0344.stayfinder.partner.service.PartnerApplicationService;
import io.github.hienpham0344.stayfinder.management.dto.ManagementJobDtos.*;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseCommands.*;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseViews.*;
import io.github.hienpham0344.stayfinder.payment.service.PaymentExceptionService;
import io.github.hienpham0344.stayfinder.payment.service.PaymentReconciliationService;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import io.github.hienpham0344.stayfinder.admin.service.AdminJobService;
import io.github.hienpham0344.stayfinder.admin.service.AccommodationSuspensionService;
import io.github.hienpham0344.stayfinder.admin.dto.AccommodationSuspensionDtos;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.UUID;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {
    private final AdminAccountService accounts;
    private final AdminModerationService moderation;
    private final PartnerApplicationService applications;
    private final OperationsQueryService operations;
    private final PaymentExceptionService paymentCases;
    private final PaymentReconciliationService reconciliation;
    private final AdminJobService jobs;
    private final AccommodationSuspensionService suspension;

    @Autowired
    public AdminController(AdminAccountService accounts, AdminModerationService moderation,
                            PartnerApplicationService applications, OperationsQueryService operations,
                            PaymentExceptionService paymentCases, PaymentReconciliationService reconciliation,
                            AdminJobService jobs, AccommodationSuspensionService suspension) {
        this.paymentCases = paymentCases;
        this.reconciliation = reconciliation;
        this.jobs = jobs;
        this.accounts = accounts;
        this.moderation = moderation;
        this.applications = applications;
        this.operations = operations;
        this.suspension = suspension;
    }

    /** Kept for existing controller unit tests that exercise unrelated admin endpoints. */
    public AdminController(AdminAccountService accounts, AdminModerationService moderation,
                           PartnerApplicationService applications, OperationsQueryService operations,
                           PaymentExceptionService paymentCases, PaymentReconciliationService reconciliation,
                           AdminJobService jobs) {
        this(accounts, moderation, applications, operations, paymentCases, reconciliation, jobs, null);
    }

    @GetMapping("/users")
    public ApiResponse<Page<ManagementViews.Account>> users(@RequestParam(required = false) UserRole role,
            @RequestParam(required = false) Boolean enabled, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(accounts.list(role, enabled, page, size));
    }

    @GetMapping("/users/{id}")
    public ApiResponse<ManagementViews.Account> user(@PathVariable UUID id) {
        return ApiResponse.success(accounts.get(id));
    }

    @PatchMapping("/users/{id}")
    public ApiResponse<ManagementViews.Account> updateUser(@PathVariable UUID id,
            @Valid @RequestBody ManagementRequests.AccountUpdate request) {
        return ApiResponse.success(accounts.update(id, request));
    }

    @GetMapping("/partner-applications")
    public ApiResponse<Page<ManagementViews.Application>> applications(
            @RequestParam(required = false) PartnerApplication.Status status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(applications.list(status, page, size));
    }

    @PostMapping("/partner-applications/{id}/decision")
    public ApiResponse<ManagementViews.Application> decideApplication(@PathVariable UUID id,
            @Valid @RequestBody ManagementRequests.Decision request) {
        return ApiResponse.success(applications.decide(id, request));
    }

    @GetMapping("/accommodations")
    public ApiResponse<Page<ManagementViews.Accommodation>> accommodations(
            @RequestParam(required = false) AccommodationStatus status, @RequestParam(required = false) UUID partnerId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(moderation.accommodations(status, partnerId, page, size));
    }

    @GetMapping("/accommodations/{id}")
    public ApiResponse<ManagementViews.PropertyDetail> accommodation(@PathVariable UUID id) {
        return ApiResponse.success(moderation.accommodation(id));
    }

    @GetMapping("/accommodations/{id}/suspension-impact")
    public ApiResponse<AccommodationSuspensionDtos.Impact> suspensionImpact(@PathVariable UUID id) {
        return ApiResponse.success(suspension.impact(id));
    }

    @PutMapping("/accommodations/{id}/suspension")
    public ApiResponse<AccommodationSuspensionDtos.DecisionResult> suspendAccommodation(@PathVariable UUID id,
            @Valid @RequestBody AccommodationSuspensionDtos.DecisionRequest request) {
        return ApiResponse.success(suspension.decide(id, request));
    }

    @GetMapping("/accommodations/{id}/rooms")
    public ApiResponse<Page<ManagementViews.Room>> rooms(@PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(moderation.rooms(id, page, size));
    }

    @PostMapping("/accommodations/{id}/moderation")
    public ApiResponse<ManagementViews.Accommodation> moderateAccommodation(@PathVariable UUID id,
            @Valid @RequestBody ManagementRequests.AccommodationModeration request) {
        return ApiResponse.success(moderation.moderateAccommodation(id, request));
    }

    @GetMapping("/reviews")
    public ApiResponse<Page<ManagementViews.Review>> reviews(@RequestParam(required = false) Boolean hidden,
            @RequestParam(required = false) UUID accommodationId, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(moderation.reviews(hidden, accommodationId, page, size));
    }

    @PostMapping("/reviews/{id}/moderation")
    public ApiResponse<ManagementViews.Review> moderateReview(@PathVariable UUID id,
            @Valid @RequestBody ManagementRequests.ReviewModeration request) {
        return ApiResponse.success(moderation.moderateReview(id, request));
    }

    @GetMapping("/bookings")
    public ApiResponse<Page<ManagementViews.Booking>> bookings(@RequestParam(required = false) BookingStatus status,
            @RequestParam(required = false) UUID userId, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(operations.adminBookings(status, userId, page, size));
    }

    @GetMapping("/bookings/{id}")
    public ApiResponse<ManagementViews.BookingDetail> booking(@PathVariable UUID id) {
        return ApiResponse.success(operations.adminBooking(id));
    }

    @GetMapping("/payments")
    public ApiResponse<Page<ManagementViews.Payment>> payments(@RequestParam(required = false) PaymentStatus status,
            @RequestParam(required = false) UUID bookingId, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(operations.adminPayments(status, bookingId, page, size));
    }

    @GetMapping("/payments/{id}")
    public ApiResponse<ManagementViews.Payment> payment(@PathVariable UUID id) {
        return ApiResponse.success(operations.adminPayment(id));
    }

    @GetMapping("/payment-anomalies")
    public ApiResponse<Page<CaseView>> paymentAnomalies(@RequestParam(required = false) String status,
            @RequestParam(required = false) String reason, @RequestParam(required = false) UUID bookingId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(paymentCases.cases(status, reason, bookingId, page, size));
    }

    @GetMapping("/payment-anomalies/{id}")
    public ApiResponse<CaseDetail> paymentAnomaly(@PathVariable UUID id) {
        return ApiResponse.success(paymentCases.caseDetail(id));
    }

    @PostMapping("/payment-anomalies/{id}/actions")
    public ApiResponse<CaseView> paymentAnomalyAction(@PathVariable UUID id,
            @Valid @RequestBody CaseActionCommand request) {
        return ApiResponse.success(paymentCases.act(id, CurrentUser.require().id(), request));
    }

    @PostMapping("/payment-anomalies/{id}/refunds")
    public ApiResponse<RefundView> createRefund(@PathVariable UUID id,
            @Valid @RequestBody CreateRefundCommand request) {
        return ApiResponse.success(paymentCases.createRefund(id, CurrentUser.require().id(), request));
    }

    @GetMapping("/payment-transfers")
    public ApiResponse<Page<TransferView>> paymentTransfers(@RequestParam(required = false) String disposition,
            @RequestParam(required = false) String paymentCode, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(paymentCases.transfers(disposition, paymentCode, page, size));
    }

    @GetMapping("/payment-refunds")
    public ApiResponse<Page<RefundView>> paymentRefunds(@RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(paymentCases.refunds(status, page, size));
    }

    @PostMapping("/payment-refunds/{id}/approve")
    public ApiResponse<RefundView> approveRefund(@PathVariable UUID id,
            @Valid @RequestBody CreateRefundCommand request) {
        return ApiResponse.success(paymentCases.approveRefund(id, CurrentUser.require().id(), request));
    }

    @PostMapping("/payment-refunds/{id}/record-transfer")
    public ApiResponse<RefundView> recordRefundTransfer(@PathVariable UUID id,
            @Valid @RequestBody CompleteRefundCommand request) {
        return ApiResponse.success(paymentCases.recordRefundTransfer(id, CurrentUser.require().id(), request));
    }

    @PostMapping("/payment-refunds/{id}/complete")
    public ApiResponse<RefundView> completeRefund(@PathVariable UUID id,
            @Valid @RequestBody CompleteRefundCommand request) {
        return ApiResponse.success(paymentCases.completeRefund(id, CurrentUser.require().id(), request));
    }

    @GetMapping("/payment-reconciliation/state")
    public ApiResponse<ReconciliationState> reconciliationState() {
        return ApiResponse.success(reconciliation.state());
    }

    @GetMapping("/payment-reconciliation/runs")
    public ApiResponse<Page<RunView>> reconciliationRuns(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(reconciliation.runs(page, size));
    }

    @PostMapping("/payment-reconciliation/runs")
    public ApiResponse<RunView> requestReconciliationRun(@Valid @RequestBody ReconciliationRunRequest request) {
        return ApiResponse.success(reconciliation.requestRun(CurrentUser.require().id(), request.from(),
                request.to(), request.advancesWatermark()));
    }

    @GetMapping("/jobs/bookings/quarantined")
    public ApiResponse<Page<QuarantinedBookingView>> quarantinedBookings(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(jobs.quarantinedBookings(page, size));
    }

    @PostMapping("/jobs/bookings/{bookingId}/requeue")
    public ApiResponse<RequeueResult> requeueBooking(@PathVariable UUID bookingId) {
        return ApiResponse.success(jobs.requeueBooking(bookingId));
    }

    @GetMapping("/jobs/rewards-outbox/quarantined")
    public ApiResponse<Page<QuarantinedRewardOutboxView>> quarantinedRewards(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(jobs.quarantinedRewards(page, size));
    }

    @PostMapping("/jobs/rewards-outbox/{bookingId}/requeue")
    public ApiResponse<RequeueResult> requeueReward(@PathVariable UUID bookingId) {
        return ApiResponse.success(jobs.requeueReward(bookingId));
    }

    @GetMapping("/statistics")
    public ApiResponse<ManagementViews.Statistics> statistics() {
        return ApiResponse.success(operations.adminStatistics());
    }

    @GetMapping("/audit-logs")
    public ApiResponse<Page<ManagementViews.Audit>> auditLogs(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(moderation.auditLogs(page, size));
    }
}
