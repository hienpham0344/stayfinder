package io.github.hienpham0344.stayfinder.review;

import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.review.dto.PartnerReviewDtos;
import io.github.hienpham0344.stayfinder.review.entity.Review;
import io.github.hienpham0344.stayfinder.review.mapper.ReviewMapper;
import io.github.hienpham0344.stayfinder.review.repository.PartnerReviewQueryRepository;
import io.github.hienpham0344.stayfinder.review.repository.ReviewRepository;
import io.github.hienpham0344.stayfinder.review.service.PartnerReviewService;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.springframework.data.domain.Page;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class PartnerReviewServiceTest {
    private final ReviewRepository reviews = mock(ReviewRepository.class);
    private final PartnerReviewQueryRepository query = mock(PartnerReviewQueryRepository.class);
    private final Instant now = Instant.parse("2027-01-01T10:00:00Z");
    private final PartnerReviewService service = new PartnerReviewService(reviews, query, Clock.fixed(now, ZoneOffset.UTC));
    private final UUID owner = UUID.randomUUID(), reviewId = UUID.randomUUID();

    @BeforeEach
    void login() {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(owner, "partner@example.test", UserRole.PARTNER), null, List.of()));
    }

    @AfterEach
    void clear() { SecurityContextHolder.clearContext(); }

    @Test
    void listAndStatisticsAlwaysUseAuthenticatedOwnerWithBoundedPaging() {
        UUID accommodation = UUID.randomUUID();
        when(query.search(eq(owner), eq(accommodation), eq(5), eq(false), any())).thenReturn(Page.empty());
        service.list(accommodation, 5, false, -1, 999);
        verify(query).search(eq(owner), eq(accommodation), eq(5), eq(false),
                argThat(page -> page.getPageNumber() == 0 && page.getPageSize() == 100));
        service.statistics(accommodation);
        verify(query).statistics(owner, accommodation);
        assertCode(ErrorCode.VALIDATION_ERROR, () -> service.list(null, 6, null, 0, 20));
    }

    @Test
    void cannotReplyToAnotherPartnersReview() {
        when(reviews.lockOwned(reviewId, owner)).thenReturn(Optional.empty());
        assertCode(ErrorCode.RESOURCE_NOT_FOUND,
                () -> service.reply(reviewId, new PartnerReviewDtos.ReplyRequest("Thank you", 0L)));
        verify(reviews, never()).saveAndFlush(any());
    }

    @Test
    void hiddenReviewCannotBeRepliedTo() {
        Review review = owned(2);
        review.setHidden(true);
        assertCode(ErrorCode.RESOURCE_CONFLICT,
                () -> service.reply(reviewId, new PartnerReviewDtos.ReplyRequest("Thank you", 2L)));
        assertNull(review.getReply());
        verify(reviews, never()).saveAndFlush(any());
    }

    @Test
    void staleReplyVersionDoesNotOverwriteNewContent() {
        Review review = owned(3);
        review.setReply("Latest reply");
        assertCode(ErrorCode.CONCURRENT_UPDATE,
                () -> service.reply(reviewId, new PartnerReviewDtos.ReplyRequest("Stale reply", 2L)));
        assertEquals("Latest reply", review.getReply());
        verify(reviews, never()).saveAndFlush(any());
    }

    @Test
    void replyUsesServerTimeAndPublicMapperIncludesPersistedReply() {
        Review review = owned(0);
        when(query.findOwned(reviewId, owner)).thenReturn(Optional.of(new PartnerReviewDtos.ReviewView(
                reviewId, null, null, "Guest", "Stay", "Room", 5, now, "Good", "Thank you", now, false, 1)));
        var saved = service.reply(reviewId, new PartnerReviewDtos.ReplyRequest("  Thank you  ", 0L));
        assertEquals("Thank you", review.getReply());
        assertEquals(now, review.getRepliedAt());
        assertEquals(1, saved.version());
        verify(reviews).saveAndFlush(review);
        var publicReview = Mappers.getMapper(ReviewMapper.class).toResponse(review);
        assertEquals("Thank you", publicReview.reply());
        assertEquals(now, publicReview.repliedAt());
    }

    @Test
    void invalidReplyIsRejectedBeforeAnyDatabaseMutation() {
        for (String invalid : new String[]{null, " ", "x".repeat(2001)}) {
            assertCode(ErrorCode.VALIDATION_ERROR,
                    () -> service.reply(reviewId, new PartnerReviewDtos.ReplyRequest(invalid, 0L)));
        }
        assertCode(ErrorCode.VALIDATION_ERROR,
                () -> service.reply(reviewId, new PartnerReviewDtos.ReplyRequest("Reply", -1L)));
        verifyNoInteractions(reviews, query);
    }

    private Review owned(long version) {
        Review review = new Review();
        review.setId(reviewId); review.setVersion(version);
        when(reviews.lockOwned(reviewId, owner)).thenReturn(Optional.of(review));
        return review;
    }

    private void assertCode(ErrorCode code, org.junit.jupiter.api.function.Executable action) {
        assertEquals(code, assertThrows(BusinessException.class, action).getErrorCode());
    }
}
