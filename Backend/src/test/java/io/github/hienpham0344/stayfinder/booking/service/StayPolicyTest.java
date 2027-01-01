package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.entity.BookingDetail;
import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import static org.junit.jupiter.api.Assertions.*;

class StayPolicyTest {
    private final LocalDate arrival = LocalDate.of(2030, 1, 2);

    @Test void cancellationStopsAtVietnamMidnight() {
        var d = room();
        assertTrue(StayService.actions(d, arrival.atStartOfDay().minusNanos(1), false).contains("CANCEL"));
        assertTrue(StayService.actions(d, arrival.atStartOfDay(), false).isEmpty());
    }

    @Test void arrivalAndNoShowCutoffsAreInclusive() {
        var d = room();
        assertFalse(StayService.actions(d, arrival.atTime(13,59), true).contains("IN"));
        assertTrue(StayService.actions(d, arrival.atTime(14,0), true).contains("IN"));
        assertFalse(StayService.actions(d, arrival.atTime(21,59), true).contains("ABSENT"));
        assertTrue(StayService.actions(d, arrival.atTime(22,0), true).contains("ABSENT"));
        d.setStayStatus("IN");
        assertFalse(StayService.actions(d, arrival.atTime(22,0), true).contains("ABSENT"));
    }

    @Test void checkoutRequiresArrivalAndAllowsLateDeparture() {
        var d = room();
        var noon = d.getCheckOutDate().atTime(12,0);
        assertFalse(StayService.actions(d, noon, true).contains("OUT"));
        d.setStayStatus("IN");
        assertTrue(StayService.actions(d, noon, true).contains("OUT"));
        assertTrue(StayService.actions(d, noon.plusSeconds(1), true).contains("OUT"));
        d.setStayStatus("OUT");
        assertTrue(StayService.actions(d, noon, true).isEmpty());
    }

    private BookingDetail room() {
        BookingDetail d = new BookingDetail();
        d.setCheckInDate(arrival);
        d.setCheckOutDate(arrival.plusDays(1));
        return d;
    }
}
