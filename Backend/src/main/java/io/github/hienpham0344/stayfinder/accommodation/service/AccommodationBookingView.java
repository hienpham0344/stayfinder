package io.github.hienpham0344.stayfinder.accommodation.service;

import java.math.BigDecimal;
import java.util.UUID;

public record AccommodationBookingView(UUID id, BigDecimal basePrice, String name, String address, UUID partnerId) {
    public AccommodationBookingView(UUID id, BigDecimal basePrice) {
        this(id, basePrice, null, null, null);
    }
    public AccommodationBookingView(UUID id, BigDecimal basePrice, String name, String address) {
        this(id, basePrice, name, address, null);
    }
}
