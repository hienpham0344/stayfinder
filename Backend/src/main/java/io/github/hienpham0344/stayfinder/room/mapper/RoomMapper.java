package io.github.hienpham0344.stayfinder.room.mapper;

import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.entity.Room;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

@Mapper(componentModel = "spring")
public interface RoomMapper {
    @Mapping(target = "stayTotal", ignore = true)
    RoomResponse toResponse(Room entity);
}
