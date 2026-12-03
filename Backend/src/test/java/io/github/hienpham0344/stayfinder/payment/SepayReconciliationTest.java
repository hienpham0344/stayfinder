package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.payment.repository.PaymentAnomalyRepository;
import io.github.hienpham0344.stayfinder.payment.service.PaymentAnomalyRecorder;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class SepayReconciliationTest {
    private final Instant now = Instant.parse("2030-06-01T00:00:00Z");

    @Test
    void legacyAnomalyRetriesUseSamePrimaryKeyForUnknownPayments() {
        PaymentAnomalyRepository repo = mock(PaymentAnomalyRepository.class);
        PaymentAnomalyRecorder recorder = new PaymentAnomalyRecorder(repo, Clock.fixed(now, ZoneOffset.UTC));
        recorder.record(null, null, "77", BigDecimal.valueOf(100000), "INVALID_PAYMENT_CODE");
        recorder.record(null, null, "77", BigDecimal.valueOf(100000), "INVALID_PAYMENT_CODE");
        var captor = org.mockito.ArgumentCaptor.forClass(UUID.class);
        verify(repo, times(2)).insertOnce(captor.capture(), isNull(), isNull(), eq("77"), eq("INVALID_PAYMENT_CODE"),
                eq(BigDecimal.valueOf(100000)), eq(now));
        assertEquals(captor.getAllValues().get(0), captor.getAllValues().get(1));
    }
}
