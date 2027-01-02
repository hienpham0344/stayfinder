package io.github.hienpham0344.stayfinder.admin;

import io.github.hienpham0344.stayfinder.admin.controller.AdminController;
import io.github.hienpham0344.stayfinder.admin.dto.AccommodationSuspensionDtos;
import io.github.hienpham0344.stayfinder.admin.service.AccommodationSuspensionService;
import io.github.hienpham0344.stayfinder.admin.service.AdminJobService;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.payment.service.PaymentExceptionService;
import io.github.hienpham0344.stayfinder.payment.service.PaymentReconciliationService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.*;

class AccommodationSuspensionControllerTest {
    @Test
    void delegatesImpactAndDecisionToSuspensionService() {
        var service = mock(AccommodationSuspensionService.class);
        var controller = new AdminController(null, null, null, null, mock(PaymentExceptionService.class),
                mock(PaymentReconciliationService.class), mock(AdminJobService.class), service);
        UUID id = UUID.randomUUID();
        var impact = new AccommodationSuspensionDtos.Impact(
                new AccommodationSuspensionDtos.AccommodationView(id, "Stay", AccommodationStatus.ACTIVE, 4),
                List.of(), 0, BigDecimal.ZERO, BigDecimal.ZERO, "key");
        when(service.impact(id)).thenReturn(impact);
        assertSame(impact, controller.suspensionImpact(id).getResult());

        var request = new AccommodationSuspensionDtos.DecisionRequest(
                AccommodationSuspensionDtos.Decision.KEEP, null, "reviewed", 4L, "key");
        var result = new AccommodationSuspensionDtos.DecisionResult(
                AccommodationSuspensionDtos.Decision.KEEP, id, 0, BigDecimal.ZERO, BigDecimal.ZERO,
                AccommodationStatus.INACTIVE);
        when(service.decide(id, request)).thenReturn(result);
        assertSame(result, controller.suspendAccommodation(id, request).getResult());
        verify(service).decide(id, request);
    }
}
