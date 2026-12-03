package io.github.hienpham0344.stayfinder.review.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.review.dto.CreateReviewRequest;
import io.github.hienpham0344.stayfinder.review.dto.ReviewResponse;
import io.github.hienpham0344.stayfinder.review.dto.UpdateReviewRequest;
import io.github.hienpham0344.stayfinder.review.service.ReviewService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import io.github.hienpham0344.stayfinder.common.validation.Paging;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.RequestParam;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
public class ReviewController {
    private static final Map<String, String> SORTS = Map.of("createdAt", "createdAt", "rating", "rating", "id", "id");
    private static final Sort DEFAULT_SORT = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
    private final ReviewService service;

    public ReviewController(ReviewService service) {
        this.service = service;
    }

    @GetMapping("/api/accommodations/{accommodationId}/reviews")
    public ResponseEntity<ApiResponse<Page<ReviewResponse>>> list(@PathVariable UUID accommodationId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) List<String> sort) {
        return ResponseEntity.ok(ApiResponse.success(service.page(accommodationId,
                Paging.sorted(page, size, sort, SORTS, DEFAULT_SORT))));
    }

    @GetMapping("/api/bookings/{bookingId}/review")
    public ResponseEntity<ApiResponse<ReviewResponse>> forBooking(@PathVariable UUID bookingId) {
        return ResponseEntity.ok(ApiResponse.success(service.findForBooking(bookingId)));
    }

    @PostMapping("/api/accommodations/{accommodationId}/reviews")
    public ResponseEntity<ApiResponse<ReviewResponse>> create(@PathVariable UUID accommodationId,
                                                               @Valid @RequestBody CreateReviewRequest request) {
        return ResponseEntity.ok(ApiResponse.success(service.create(accommodationId, request)));
    }

    @GetMapping("/api/accommodations/{accommodationId}/reviews/page")
    public ResponseEntity<ApiResponse<Page<ReviewResponse>>> pageAlias(@PathVariable UUID accommodationId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) List<String> sort) {
        return list(accommodationId, page, size, sort);
    }

    @PatchMapping("/api/reviews/{reviewId}")
    public ResponseEntity<ApiResponse<ReviewResponse>> update(@PathVariable UUID reviewId,
                                                               @Valid @RequestBody UpdateReviewRequest request) {
        return ResponseEntity.ok(ApiResponse.success(service.update(reviewId, request)));
    }

    @DeleteMapping("/api/reviews/{reviewId}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID reviewId) {
        service.delete(reviewId);
        return ResponseEntity.ok(ApiResponse.success(null));
    }
}
