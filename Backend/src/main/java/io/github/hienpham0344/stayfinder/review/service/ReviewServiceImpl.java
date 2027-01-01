package io.github.hienpham0344.stayfinder.review.service;

import io.github.hienpham0344.stayfinder.accommodation.service.AccommodationLookup;
import io.github.hienpham0344.stayfinder.booking.service.BookingEligibility;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.review.dto.CreateReviewRequest;
import io.github.hienpham0344.stayfinder.review.dto.ReviewResponse;
import io.github.hienpham0344.stayfinder.review.dto.UpdateReviewRequest;
import io.github.hienpham0344.stayfinder.review.entity.Review;
import io.github.hienpham0344.stayfinder.review.mapper.ReviewMapper;
import io.github.hienpham0344.stayfinder.review.repository.ReviewRepository;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class ReviewServiceImpl implements ReviewService {
    private final ReviewRepository reviewRepository;
    private final BookingEligibility bookingEligibility;
    private final AccommodationLookup accommodationLookup;
    private final ReviewMapper mapper;

    public ReviewServiceImpl(ReviewRepository reviewRepository, BookingEligibility bookingEligibility,
                             AccommodationLookup accommodationLookup,
                             ReviewMapper mapper) {
        this.reviewRepository = reviewRepository;
        this.bookingEligibility = bookingEligibility;
        this.accommodationLookup = accommodationLookup;
        this.mapper = mapper;
    }

    @Override
    @Transactional(readOnly = true)
    public ReviewResponse findForBooking(UUID bookingId) {
        UUID userId = CurrentUser.require().id();
        return reviewRepository.findByBookingIdAndUserId(bookingId, userId).map(mapper::toResponse).orElse(null);
    }

    @Override
    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<ReviewResponse> page(UUID accommodationId, org.springframework.data.domain.Pageable page) {
        requirePublicAccommodation(accommodationId);
        return reviewRepository.findByAccommodationIdAndHiddenFalse(accommodationId, page).map(mapper::toResponse);
    }

    private void requirePublicAccommodation(UUID id) {
        if (accommodationLookup.findBookingView(id).isEmpty()) throw new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND);
    }

    @Override
    @Transactional
    public ReviewResponse create(UUID accommodationId, CreateReviewRequest request) {
        UUID userId = CurrentUser.require().id();
        var accommodation = accommodationLookup.findBookingView(accommodationId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
        if (accommodation.partnerId() != null && accommodation.partnerId().equals(userId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Partners cannot review their own accommodation");
        }
        if (!bookingEligibility.hasCompletedBookingForAccommodation(userId, request.bookingId(), accommodationId)) {
            throw new BusinessException(ErrorCode.BOOKING_SNAPSHOT_REQUIRED);
        }
        if (reviewRepository.findByBookingIdAndUserId(request.bookingId(), userId).isPresent()) {
            throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE);
        }
        Review review = new Review();
        review.setUserId(userId);
        review.setBookingId(request.bookingId());
        review.setAccommodationId(accommodationId);
        review.setRating(request.rating());
        review.setComment(request.comment());
        review.setCreatedAt(Instant.now());
        return mapper.toResponse(reviewRepository.save(review));
    }

    @Override
    @Transactional
    public ReviewResponse update(UUID reviewId, UpdateReviewRequest request) {
        Review review = ownedReview(reviewId);
        if (review.isHidden()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Moderated reviews cannot be edited");
        }
        if (review.getReply() != null || review.getRepliedAt() != null) {
            throw new BusinessException(ErrorCode.RESOURCE_CONFLICT, "Reviews cannot be edited after the partner has replied");
        }
        if (request.rating() == null && request.comment() == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if (request.rating() != null) review.setRating(request.rating());
        if (request.comment() != null) review.setComment(request.comment());
        return mapper.toResponse(reviewRepository.save(review));
    }

    @Override
    @Transactional
    public void delete(UUID reviewId) {
        Review review = ownedReview(reviewId);
        if (review.isHidden()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Moderated reviews cannot be deleted");
        }
        reviewRepository.delete(review);
    }

    private Review ownedReview(UUID reviewId) {
        UUID userId = CurrentUser.require().id();
        return reviewRepository.findById(reviewId)
                .filter(review -> userId.equals(review.getUserId()))
                .orElseThrow(() -> new BusinessException(ErrorCode.FORBIDDEN));
    }
}
