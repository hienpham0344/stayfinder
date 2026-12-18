package io.github.hienpham0344.stayfinder.management.repository;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

@Entity
@Immutable
@Table(name = "booking_partner_owners")
@IdClass(BookingPartnerOwner.Key.class)
public class BookingPartnerOwner {
    @Id
    @Column(name = "booking_id", nullable = false, updatable = false)
    private UUID bookingId;

    @Id
    @Column(name = "partner_id", nullable = false, updatable = false)
    private UUID partnerId;

    @Column(name = "detail_count", nullable = false, updatable = false)
    private int detailCount;

    protected BookingPartnerOwner() { }

    public UUID getBookingId() { return bookingId; }

    public UUID getPartnerId() { return partnerId; }

    public int getDetailCount() { return detailCount; }

    public static final class Key implements Serializable {
        private UUID bookingId;
        private UUID partnerId;

        public Key() { }

        public Key(UUID bookingId, UUID partnerId) {
            this.bookingId = bookingId;
            this.partnerId = partnerId;
        }

        @Override
        public boolean equals(Object other) {
            if (this == other) return true;
            if (!(other instanceof Key key)) return false;
            return Objects.equals(bookingId, key.bookingId) && Objects.equals(partnerId, key.partnerId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(bookingId, partnerId);
        }
    }
}
