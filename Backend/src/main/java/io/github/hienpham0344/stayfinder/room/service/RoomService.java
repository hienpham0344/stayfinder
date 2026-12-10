package io.github.hienpham0344.stayfinder.room.service;

import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import org.springframework.data.domain.Page;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface RoomService {
    Page<RoomResponse> listAvailable(UUID accommodationId, LocalDate checkIn, LocalDate checkOut, int guests,
                                     int page, int size, List<String> sort);

    RoomResponse get(UUID accommodationId, UUID roomId);

    AvailableRoom getAvailableRoom(UUID accommodationId, UUID roomId, LocalDate checkIn, LocalDate checkOut,
                                   int guests);

    record AvailableRoom(RoomResponse room, String accommodationName) {
    }
}
