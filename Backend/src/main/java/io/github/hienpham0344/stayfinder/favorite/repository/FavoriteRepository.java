package io.github.hienpham0344.stayfinder.favorite.repository;

import io.github.hienpham0344.stayfinder.favorite.entity.Favorite;
import io.github.hienpham0344.stayfinder.accommodation.entity.Accommodation;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;
import java.util.List;

public interface FavoriteRepository extends JpaRepository<Favorite, UUID> {
    interface SavedStay {
        Accommodation getStay();
        String getThumbnailUrl();
    }

    @Query(value = """
            select a as stay, (select i.url from Image i where i.accommodationId=a.id
                 and trim(i.url)<>'' order by i.id limit 1) as thumbnailUrl
            from Accommodation a join Favorite f on f.accommodationId=a.id
            where f.userId=:userId and a.status=io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus.ACTIVE
            """, countQuery = """
            select count(a) from Accommodation a join Favorite f on f.accommodationId=a.id
            where f.userId=:userId and a.status=io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus.ACTIVE
            """)
    org.springframework.data.domain.Page<SavedStay> accommodations(
            @org.springframework.data.repository.query.Param("userId") UUID userId, org.springframework.data.domain.Pageable page);
    org.springframework.data.domain.Page<Favorite> findByUserId(UUID userId, org.springframework.data.domain.Pageable page);
    @org.springframework.data.jpa.repository.Query("select f.accommodationId from Favorite f where f.userId=:userId and f.accommodationId in :ids")
    List<UUID> findFavoritedAccommodationIds(@org.springframework.data.repository.query.Param("userId") UUID userId,
            @org.springframework.data.repository.query.Param("ids") java.util.Collection<UUID> ids);
    Optional<Favorite> findByUserIdAndAccommodationId(UUID userId, UUID accommodationId);
}
