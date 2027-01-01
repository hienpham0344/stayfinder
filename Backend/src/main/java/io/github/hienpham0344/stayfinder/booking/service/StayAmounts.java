package io.github.hienpham0344.stayfinder.booking.service;

import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.booking.entity.BookingDetail;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

final class StayAmounts {
    private StayAmounts() {}

    // Cumulative rounding assigns every đồng exactly once for legacy bookings.
    static Map<UUID, BigDecimal> net(Booking booking, List<BookingDetail> details) {
        Map<UUID, BigDecimal> amounts = new HashMap<>();
        BigDecimal subtotal = details.stream().map(BookingDetail::getSubtotal).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal running = BigDecimal.ZERO;
        BigDecimal assigned = BigDecimal.ZERO;
        for (var detail : details.stream().sorted(Comparator.comparing(BookingDetail::getId)).toList()) {
            running = running.add(detail.getSubtotal());
            BigDecimal cumulative = booking.getTotalPrice().multiply(running).divide(subtotal, 0, RoundingMode.HALF_UP);
            amounts.put(detail.getId(), detail.getNetAmount() == null ? cumulative.subtract(assigned) : detail.getNetAmount());
            assigned = cumulative;
        }
        return amounts;
    }
}
