package io.github.hienpham0344.stayfinder.favorite.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.favorite.dto.FavoriteResponse;
import io.github.hienpham0344.stayfinder.favorite.service.FavoriteService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import io.github.hienpham0344.stayfinder.common.validation.Paging;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.RequestParam;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/favorites")
public class FavoriteController {
    private static final Map<String, String> SORTS = Map.of("id", "id");
    private final FavoriteService service;

    public FavoriteController(FavoriteService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<Page<FavoriteResponse>>> list(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) List<String> sort) {
        return ResponseEntity.ok(ApiResponse.success(service.page(
                Paging.sorted(page, size, sort, SORTS, Sort.by(Sort.Order.desc("id"))))));
    }

    @GetMapping("/page")
    public ResponseEntity<ApiResponse<Page<FavoriteResponse>>> pageAlias(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) List<String> sort) {
        return list(page, size, sort);
    }

    @GetMapping("/check")
    public ResponseEntity<ApiResponse<Set<UUID>>> check(
            @RequestParam(name = "accommodationIds") List<UUID> accommodationIds) {
        return ResponseEntity.ok(ApiResponse.success(service.check(accommodationIds)));
    }

    @PutMapping("/{accommodationId}")
    public ResponseEntity<ApiResponse<FavoriteResponse>> add(@PathVariable UUID accommodationId) {
        return ResponseEntity.ok(ApiResponse.success(service.add(accommodationId)));
    }

    @GetMapping("/accommodations")
    public ApiResponse<org.springframework.data.domain.Page<io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationResponse>> accommodations(
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(service.accommodations(io.github.hienpham0344.stayfinder.common.validation.Paging.newest(page, size)));
    }

    @DeleteMapping("/{accommodationId}")
    public ResponseEntity<ApiResponse<Void>> remove(@PathVariable UUID accommodationId) {
        service.remove(accommodationId);
        return ResponseEntity.ok(ApiResponse.success(null));
    }
}
