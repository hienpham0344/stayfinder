package io.github.hienpham0344.stayfinder.review.repository;

import io.github.hienpham0344.stayfinder.review.entity.Review;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ReviewRepository extends JpaRepository<Review, UUID> {
    org.springframework.data.domain.Page<Review> findByAccommodationIdAndHiddenFalse(UUID accommodationId, org.springframework.data.domain.Pageable page);
    List<Review> findByAccommodationIdOrderByCreatedAtDesc(UUID accommodationId);
    Optional<Review> findByBookingIdAndUserId(UUID bookingId, UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Review r where r.id = :id and exists (select a.id from Accommodation a "
            + "where a.id = r.accommodationId and a.partnerId = :partnerId)")
    Optional<Review> lockOwned(@Param("id") UUID id, @Param("partnerId") UUID partnerId);
}
