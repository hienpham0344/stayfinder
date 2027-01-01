package io.github.hienpham0344.stayfinder.admin;

import io.github.hienpham0344.stayfinder.admin.controller.AdminController;
import io.github.hienpham0344.stayfinder.admin.service.AdminJobService;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.management.dto.ManagementJobDtos.RequeueResult;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseCommands.CompleteRefundCommand;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseCommands.CreateRefundCommand;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseViews.CaseView;
import io.github.hienpham0344.stayfinder.payment.service.PaymentExceptionService;
import io.github.hienpham0344.stayfinder.payment.service.PaymentReconciliationService;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AdminControllerOpsTest {
    private final PaymentExceptionService cases = mock(PaymentExceptionService.class);
    private final PaymentReconciliationService reconciliation = mock(PaymentReconciliationService.class);
    private final AdminJobService jobs = mock(AdminJobService.class);
    private final AdminController controller = new AdminController(null, null, null, null, cases, reconciliation, jobs);

    @AfterEach
    void cleanup() { SecurityContextHolder.clearContext(); }

    @Test
    void controllerIsAdminOnly() {
        assertEquals("hasRole('ADMIN')", AdminController.class.getAnnotation(PreAuthorize.class).value());
    }

    @Test
    void anomalyListDelegatesFilters() {
        UUID booking = UUID.randomUUID();
        when(cases.cases("OPEN", "X", booking, 1, 5)).thenReturn(new PageImpl<CaseView>(List.of()));
        assertNotNull(controller.paymentAnomalies("OPEN", "X", booking, 1, 5).getResult());
        verify(cases).cases("OPEN", "X", booking, 1, 5);
    }

    @Test
    void refundStagesUseAuthenticatedActor() {
        UUID actor = UUID.randomUUID();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(actor, "a@x.io", UserRole.ADMIN), null, List.of()));
        UUID id = UUID.randomUUID();
        var cmd = new CompleteRefundCommand(UUID.randomUUID(), 0, "ref", "note", null);
        var approval = new CreateRefundCommand(UUID.randomUUID(), 0, "reviewed", null);
        controller.approveRefund(id, approval);
        verify(cases).approveRefund(id, actor, approval);
        controller.recordRefundTransfer(id, cmd);
        verify(cases).recordRefundTransfer(id, actor, cmd);
        controller.completeRefund(id, cmd);
        verify(cases).completeRefund(id, actor, cmd);
    }

    @Test
    void requeueDelegates() {
        UUID id = UUID.randomUUID();
        when(jobs.requeueBooking(id)).thenReturn(new RequeueResult(id, true));
        assertTrue(controller.requeueBooking(id).getResult().requeued());
    }
}
