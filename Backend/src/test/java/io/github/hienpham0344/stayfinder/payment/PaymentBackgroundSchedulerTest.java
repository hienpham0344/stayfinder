package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.payment.service.IncomingTransferApplicationCoordinator;
import io.github.hienpham0344.stayfinder.payment.service.PaymentBackgroundScheduler;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.*;

class PaymentBackgroundSchedulerTest {
    private final IncomingTransferApplicationCoordinator coordinator = mock(IncomingTransferApplicationCoordinator.class);

    @Test
    void retriesDueTransfersAndSwallowsFailures() {
        when(coordinator.retryDue(100)).thenReturn(2).thenThrow(new IllegalStateException("boom"));
        var scheduler = new PaymentBackgroundScheduler(coordinator);
        scheduler.retryTransfers();
        assertDoesNotThrow(scheduler::retryTransfers);
        verify(coordinator, times(2)).retryDue(100);
    }
}
