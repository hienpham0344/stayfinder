package io.github.hienpham0344.stayfinder.review;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.booking.service.BookingEligibility;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.review.dto.UpdateReviewRequest;
import io.github.hienpham0344.stayfinder.review.entity.Review;
import io.github.hienpham0344.stayfinder.review.mapper.ReviewMapper;
import io.github.hienpham0344.stayfinder.review.repository.ReviewRepository;
import io.github.hienpham0344.stayfinder.review.service.ReviewServiceImpl;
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

class ReviewServiceTest {
    private final ReviewRepository repository = mock(ReviewRepository.class);
    private final ReviewServiceImpl service = new ReviewServiceImpl(repository, mock(BookingEligibility.class),
            mock(AccommodationLookup.class), Mappers.getMapper(ReviewMapper.class));

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void patchingOnlyCommentPreservesTheExistingRating() {
        UUID userId = UUID.randomUUID();
        UUID reviewId = UUID.randomUUID();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(userId, "user@example.com", UserRole.CUSTOMER), null, List.of()));
        Review review = new Review();
        review.setId(reviewId);
        review.setUserId(userId);
        review.setRating(5);
        review.setComment("old");
        when(repository.findById(reviewId)).thenReturn(Optional.of(review));
        when(repository.save(any(Review.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.update(reviewId, new UpdateReviewRequest(null, "new"));

        assertEquals(5, review.getRating());
        assertEquals("new", review.getComment());
    }

    private void login(UUID userId) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(userId, "user@example.com", UserRole.CUSTOMER), null, List.of()));
    }

    @Test
    void bookingReviewLookupIsScopedToCurrentUser() {
        UUID userId = UUID.randomUUID();
        UUID bookingId = UUID.randomUUID();
        login(userId);
        Review review = new Review();
        review.setUserId(userId);
        review.setBookingId(bookingId);
        review.setRating(4);
        when(repository.findByBookingIdAndUserId(bookingId, userId)).thenReturn(Optional.of(review));
        assertEquals(4, service.findForBooking(bookingId).rating());
        verify(repository).findByBookingIdAndUserId(bookingId, userId);
    }

    @Test
    void bookingReviewLookupReturnsNullWhenAbsentOrNotOwned() {
        login(UUID.randomUUID());
        when(repository.findByBookingIdAndUserId(any(), any())).thenReturn(Optional.empty());
        org.junit.jupiter.api.Assertions.assertNull(service.findForBooking(UUID.randomUUID()));
    }

    @Test
    void controllerAppliesDefaultSortAllowlistAndBounds() {
        io.github.hienpham0344.stayfinder.review.service.ReviewService svc =
                mock(io.github.hienpham0344.stayfinder.review.service.ReviewService.class);
        var controller = new io.github.hienpham0344.stayfinder.review.controller.ReviewController(svc);
        UUID acc = UUID.randomUUID();
        var captor = org.mockito.ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        when(svc.page(any(), any())).thenReturn(org.springframework.data.domain.Page.empty());
        controller.list(acc, 0, 500, null);
        verify(svc).page(eq(acc), captor.capture());
        assertEquals(100, captor.getValue().getPageSize());
        assertEquals("createdAt: DESC,id: DESC", captor.getValue().getSort().toString());
        controller.list(acc, 0, 20, List.of("rating,asc"));
        verify(svc, times(2)).page(eq(acc), captor.capture());
        assertEquals("rating: ASC,id: DESC", captor.getValue().getSort().toString());
        org.junit.jupiter.api.Assertions.assertThrows(io.github.hienpham0344.stayfinder.common.exception.BusinessException.class,
                () -> controller.list(acc, 0, 20, List.of("hidden")));
    }
}
