package io.github.hienpham0344.stayfinder.review.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class PartnerReviewDtos {
    private PartnerReviewDtos() { }

    public record ReviewView(UUID id, UUID bookingId, UUID accommodationId, String guestName,
                             String stayName, String roomName, Integer rating, Instant createdAt,
                             String comment, String reply, Instant repliedAt, boolean hidden, long version) { }

    public record Statistics(long totalReviews, double averageRating, long repliedCount,
                             long unrepliedCount, long satisfiedCount, long hiddenCount) { }

    public record ReplyRequest(@NotBlank @Size(max = 2000) String reply, @NotNull @Min(0) Long version) { }
}
