package io.github.hienpham0344.stayfinder.payment.settlement;

import io.github.hienpham0344.stayfinder.audit.service.AuditService;
import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SettlementServiceTest {
    private final SettlementRepository repository = mock(SettlementRepository.class);
    private final BookingPolicy policy = mock(BookingPolicy.class);
    private final AuditService audit = mock(AuditService.class);
    private final UUID partner = UUID.randomUUID();
    private final SettlementService service = new SettlementService(repository, policy, audit, new BigDecimal("12.5"));

    private SettlementView preview(boolean pending, LocalDate today) {
        when(policy.today()).thenReturn(today);
        when(repository.revenue(YearMonth.of(2026, 1), partner)).thenReturn(List.of(
                new SettlementRepository.Revenue(partner, "Partner", 2, BigDecimal.valueOf(104),
                        BigDecimal.valueOf(4), pending)));
        return service.monthly("2026-01", partner).getFirst();
    }

    @Test
    void roundsCommissionOnceAfterRefunds() {
        var row = preview(false, LocalDate.of(2026, 2, 1));
        assertEquals("READY", row.status());
        assertEquals(BigDecimal.valueOf(13), row.commission());
        assertEquals(BigDecimal.valueOf(87), row.payout());
    }

    @Test
    void refusesOpenMonthAndUnresolvedRefunds() {
        var request = new PayoutRequest(BigDecimal.valueOf(87), "TX1", "https://example.test/tx1");
        assertEquals("OPEN", preview(false, LocalDate.of(2026, 1, 31)).status());
        assertThrows(BusinessException.class, () -> service.record("2026-01", partner, UUID.randomUUID(), request));
        assertEquals("REFUND_PENDING", preview(true, LocalDate.of(2026, 2, 1)).status());
        assertThrows(BusinessException.class, () -> service.record("2026-01", partner, UUID.randomUUID(), request));
        verify(repository, never()).insert(any(), any(), any());
        verifyNoInteractions(audit);
    }

    @Test
    void invalidMonthAndCommissionAreRejected() {
        assertThrows(BusinessException.class, () -> service.monthly("2026-13", partner));
        assertThrows(IllegalArgumentException.class,
                () -> new SettlementService(repository, policy, audit, BigDecimal.valueOf(101)));
    }
}
