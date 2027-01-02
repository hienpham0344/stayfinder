package io.github.hienpham0344.stayfinder.accommodation.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;

import java.math.BigDecimal;
import java.util.UUID;

public record AccommodationResponse(UUID id, String name, String address, BigDecimal latitude,
                                    BigDecimal longitude, String description, BigDecimal basePrice,
                                    AccommodationStatus status, UUID typeId, UUID matchedRoomId, BigDecimal matchedPrice,
                                    @JsonInclude(JsonInclude.Include.NON_NULL) String thumbnailUrl,
                                    @JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal stayTotal) {
    public AccommodationResponse(UUID id, String name, String address, BigDecimal latitude,
                                 BigDecimal longitude, String description, BigDecimal basePrice,
                                 AccommodationStatus status, UUID typeId, UUID matchedRoomId, BigDecimal matchedPrice,
                                 String thumbnailUrl) {
        this(id, name, address, latitude, longitude, description, basePrice, status, typeId,
                matchedRoomId, matchedPrice, thumbnailUrl, null);
    }

    public AccommodationResponse(UUID id, String name, String address, BigDecimal latitude,
                                 BigDecimal longitude, String description, BigDecimal basePrice,
                                 AccommodationStatus status, UUID typeId, UUID matchedRoomId, BigDecimal matchedPrice) {
        this(id, name, address, latitude, longitude, description, basePrice, status, typeId, matchedRoomId, matchedPrice, null);
    }

    public AccommodationResponse(UUID id, String name, String address, BigDecimal latitude,
                                 BigDecimal longitude, String description, BigDecimal basePrice,
                                 AccommodationStatus status, UUID typeId) {
        this(id, name, address, latitude, longitude, description, basePrice, status, typeId, null, null, null);
    }
}
