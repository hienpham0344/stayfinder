package io.github.hienpham0344.stayfinder.review.service;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.common.validation.Paging;
import io.github.hienpham0344.stayfinder.management.service.ManagementValidation;
import io.github.hienpham0344.stayfinder.review.dto.PartnerReviewDtos;
import io.github.hienpham0344.stayfinder.review.repository.PartnerReviewQueryRepository;
import io.github.hienpham0344.stayfinder.review.repository.ReviewRepository;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.UUID;

@Service
@PreAuthorize("hasRole('PARTNER')")
@Transactional(readOnly = true)
public class PartnerReviewService {
    private final ReviewRepository reviews;
    private final PartnerReviewQueryRepository query;
    private final Clock clock;

    public PartnerReviewService(ReviewRepository reviews, PartnerReviewQueryRepository query, Clock clock) {
        this.reviews = reviews;
        this.query = query;
        this.clock = clock;
    }

    public Page<PartnerReviewDtos.ReviewView> list(UUID accommodationId, Integer rating, Boolean replied, int page, int size) {
        if (rating != null && (rating < 1 || rating > 5)) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        return query.search(CurrentUser.require().id(), accommodationId, rating, replied, Paging.newest(page, size));
    }

    public PartnerReviewDtos.Statistics statistics(UUID accommodationId) {
        return query.statistics(CurrentUser.require().id(), accommodationId);
    }

    @Transactional
    public PartnerReviewDtos.ReviewView reply(UUID id, PartnerReviewDtos.ReplyRequest request) {
        if (request.reply() == null || request.reply().isBlank() || request.reply().length() > 2000
                || request.version() == null || request.version() < 0) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        UUID owner = CurrentUser.require().id();
        var review = reviews.lockOwned(id, owner).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        ManagementValidation.version(request.version(), review.getVersion());
        if (review.isHidden()) throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
        review.setReply(request.reply().trim());
        review.setRepliedAt(clock.instant());
        reviews.saveAndFlush(review);
        return query.findOwned(id, owner).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
    }
}
