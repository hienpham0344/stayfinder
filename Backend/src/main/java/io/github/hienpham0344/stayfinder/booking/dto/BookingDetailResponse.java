package io.github.hienpham0344.stayfinder.booking.dto;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
public record BookingDetailResponse(UUID id, UUID roomSnapshotId, LocalDate checkInDate,
                                    LocalDate checkOutDate, Integer quantity, BigDecimal subtotal,
                                    UUID accommodationId, String accommodationName, UUID roomId, String roomName, Integer guests,
                                    String stayStatus, BigDecimal netAmount) {
    public BookingDetailResponse(UUID id, UUID roomSnapshotId, LocalDate checkInDate, LocalDate checkOutDate,
                                 Integer quantity, BigDecimal subtotal, UUID accommodationId, String accommodationName,
                                 UUID roomId, String roomName, Integer guests) {
        this(id, roomSnapshotId, checkInDate, checkOutDate, quantity, subtotal, accommodationId, accommodationName,
                roomId, roomName, guests, "EXPECTED", null);
    }
    public BookingDetailResponse(UUID id, UUID roomSnapshotId, LocalDate checkInDate, LocalDate checkOutDate,
                                 Integer quantity, BigDecimal subtotal, UUID accommodationId, String accommodationName, UUID roomId, String roomName) {
        this(id,roomSnapshotId,checkInDate,checkOutDate,quantity,subtotal,accommodationId,accommodationName,roomId,roomName,null);
    }
}
