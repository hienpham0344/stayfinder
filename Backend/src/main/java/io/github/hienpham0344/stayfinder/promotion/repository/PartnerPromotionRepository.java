package io.github.hienpham0344.stayfinder.promotion.repository;

import io.github.hienpham0344.stayfinder.promotion.entity.PartnerPromotion;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
import java.util.UUID;

public interface PartnerPromotionRepository extends JpaRepository<PartnerPromotion, UUID> {
    Optional<PartnerPromotion> findByAccommodationIdAndCode(UUID accommodationId, String code);
    boolean existsByAccommodationIdAndCode(UUID accommodationId, String code);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PartnerPromotion p where p.accommodationId = :accommodationId and p.code = :code")
    Optional<PartnerPromotion> lockByCode(@Param("accommodationId") UUID accommodationId, @Param("code") String code);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PartnerPromotion p where p.id = :id")
    Optional<PartnerPromotion> lockById(@Param("id") UUID id);
    @Query("select p from PartnerPromotion p where exists (select a.id from Accommodation a where a.id = p.accommodationId and a.partnerId = :partnerId) "
            + "and (:accommodationId is null or p.accommodationId = :accommodationId)")
    Page<PartnerPromotion> findOwned(@Param("partnerId") UUID partnerId, @Param("accommodationId") UUID accommodationId, Pageable pageable);
    @Query("select p.accommodationId from PartnerPromotion p where p.id = :id and exists (select a.id from Accommodation a where a.id = p.accommodationId and a.partnerId = :partnerId)")
    Optional<UUID> findOwnedAccommodationId(@Param("id") UUID id, @Param("partnerId") UUID partnerId);
}
