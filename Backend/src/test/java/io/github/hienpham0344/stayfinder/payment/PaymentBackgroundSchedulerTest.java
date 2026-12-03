package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.service.IncomingTransferApplicationCoordinator;
import io.github.hienpham0344.stayfinder.payment.service.PaymentBackgroundScheduler;
import io.github.hienpham0344.stayfinder.payment.service.PaymentReconciliationService;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.*;

class PaymentBackgroundSchedulerTest {
    private final IncomingTransferApplicationCoordinator coordinator = mock(IncomingTransferApplicationCoordinator.class);
    private final PaymentReconciliationService reconciliation = mock(PaymentReconciliationService.class);

    @Test
    void retriesDueTransfersAndSwallowsFailures() {
        when(coordinator.retryDue(100)).thenReturn(2).thenThrow(new IllegalStateException("boom"));
        var scheduler = new PaymentBackgroundScheduler(coordinator, reconciliation, false);
        scheduler.retryTransfers();
        assertDoesNotThrow(scheduler::retryTransfers);
        verify(coordinator, times(2)).retryDue(100);
    }

    @Test
    void reconciliationSkippedWhenDisabled() {
        new PaymentBackgroundScheduler(coordinator, reconciliation, false).pollReconciliation();
        verifyNoInteractions(reconciliation);
    }

    @Test
    void reconciliationDisabledErrorDoesNotCrash() {
        when(reconciliation.runNext()).thenThrow(new BusinessException(ErrorCode.PAYMENT_RECONCILIATION_DISABLED));
        var scheduler = new PaymentBackgroundScheduler(coordinator, reconciliation, true);
        assertDoesNotThrow(scheduler::pollReconciliation);
        verify(reconciliation).runNext();
    }
}
