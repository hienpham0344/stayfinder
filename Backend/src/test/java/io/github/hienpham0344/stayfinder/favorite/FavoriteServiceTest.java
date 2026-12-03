package io.github.hienpham0344.stayfinder.favorite;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationBookingView;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.favorite.entity.Favorite;
import io.github.hienpham0344.stayfinder.favorite.mapper.FavoriteMapper;
import io.github.hienpham0344.stayfinder.favorite.repository.FavoriteRepository;
import io.github.hienpham0344.stayfinder.favorite.service.FavoriteServiceImpl;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class FavoriteServiceTest {
    private final FavoriteRepository favoriteRepository = mock(FavoriteRepository.class);
    private final AccommodationLookup accommodationLookup = mock(AccommodationLookup.class);
    private final FavoriteServiceImpl service = new FavoriteServiceImpl(favoriteRepository, accommodationLookup,
            Mappers.getMapper(FavoriteMapper.class), Mappers.getMapper(io.github.hienpham0344.stayfinder.accommodation.mapper.AccommodationMapper.class));

    @AfterEach
    void clearSecurityContext() { SecurityContextHolder.clearContext(); }

    @Test
    void addingAnExistingFavoriteIsIdempotent() {
        UUID userId = UUID.randomUUID();
        UUID accommodationId = UUID.randomUUID();
        authenticate(userId);
        Favorite existing = new Favorite();
        existing.setId(UUID.randomUUID());
        existing.setUserId(userId);
        existing.setAccommodationId(accommodationId);
        when(accommodationLookup.findBookingView(accommodationId))
                .thenReturn(Optional.of(new AccommodationBookingView(accommodationId, null)));
        when(favoriteRepository.findByUserIdAndAccommodationId(userId, accommodationId)).thenReturn(Optional.of(existing));

        assertEquals(existing.getId(), service.add(accommodationId).id());
        verify(favoriteRepository, never()).save(any());
    }

    @Test
    void checkReturnsOnlyFavoritedIdsForCurrentUser() {
        UUID userId = UUID.randomUUID();
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        authenticate(userId);
        when(favoriteRepository.findFavoritedAccommodationIds(eq(userId), any())).thenReturn(List.of(a));
        assertEquals(java.util.Set.of(a), service.check(List.of(a, b, a)));
    }

    @Test
    void checkRejectsMoreThan100IdsAndShortCircuitsEmpty() {
        authenticate(UUID.randomUUID());
        List<UUID> many = java.util.stream.Stream.generate(UUID::randomUUID).limit(101).toList();
        org.junit.jupiter.api.Assertions.assertThrows(io.github.hienpham0344.stayfinder.common.exception.BusinessException.class,
                () -> service.check(many));
        assertEquals(java.util.Set.of(), service.check(List.of()));
        verifyNoInteractions(favoriteRepository);
    }

    @Test
    void controllerListUsesIdDescDefaultAndSortAllowlist() {
        io.github.hienpham0344.stayfinder.favorite.service.FavoriteService svc =
                mock(io.github.hienpham0344.stayfinder.favorite.service.FavoriteService.class);
        var controller = new io.github.hienpham0344.stayfinder.favorite.controller.FavoriteController(svc);
        var captor = org.mockito.ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        when(svc.page(any())).thenReturn(org.springframework.data.domain.Page.empty());
        controller.list(0, 0, null);
        verify(svc).page(captor.capture());
        assertEquals(1, captor.getValue().getPageSize());
        assertEquals("id: DESC", captor.getValue().getSort().toString());
        org.junit.jupiter.api.Assertions.assertThrows(io.github.hienpham0344.stayfinder.common.exception.BusinessException.class,
                () -> controller.list(0, 20, List.of("userId")));
    }

    private void authenticate(UUID userId) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(userId, "user@example.com", UserRole.CUSTOMER), null, List.of()));
    }
}
