package io.github.hienpham0344.stayfinder.room.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;

import java.math.BigDecimal;
import java.util.UUID;

public record RoomResponse(UUID id, UUID accommodationId, UUID roomTypeId, String name,
                           BigDecimal price, String description, RoomStatus status, Integer capacity,
                           @JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal stayTotal) {
    public RoomResponse(UUID id, UUID accommodationId, UUID roomTypeId, String name,
                        BigDecimal price, String description, RoomStatus status, Integer capacity) {
        this(id, accommodationId, roomTypeId, name, price, description, status, capacity, null);
    }

    public RoomResponse(UUID id, UUID accommodationId, UUID roomTypeId, String name,
                        BigDecimal price, String description, RoomStatus status) {
        this(id, accommodationId, roomTypeId, name, price, description, status, 1);
    }
}
