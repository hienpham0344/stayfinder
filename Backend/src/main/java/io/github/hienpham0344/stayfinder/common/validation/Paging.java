package io.github.hienpham0344.stayfinder.common.validation;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

/** Bounded paging and allowlisted sorting shared by all list endpoints. */
public final class Paging {
    public static final int DEFAULT_PAGE = 0;
    public static final int DEFAULT_SIZE = 20;
    public static final int MIN_SIZE = 1;
    public static final int MAX_SIZE = 100;
    public static final long MAX_OFFSET = 10_000L;
    private static final String ID = "id";

    private Paging() { }

    /** createdAt DESC, id DESC. */
    public static PageRequest newest(int page, int size) {
        return of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc(ID)));
    }

    /** Bounded page request with explicit sort. */
    public static PageRequest of(int page, int size, Sort sort) {
        int p = Math.max(DEFAULT_PAGE, page);
        int s = Math.min(MAX_SIZE, Math.max(MIN_SIZE, size));
        if ((long) p * s > MAX_OFFSET) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        return PageRequest.of(p, s, sort);
    }

    /** Bounded page request sorted by id DESC only. */
    public static PageRequest of(int page, int size) {
        return of(page, size, Sort.by(Sort.Order.desc(ID)));
    }

    /**
     * Sorted request from client sort tokens ("prop" or "prop,asc|desc"; null/blank = defaultSort).
     * allowed maps public sort keys to entity properties; unknown keys are rejected.
     * An id DESC tie-breaker is appended unless id is already sorted.
     */
    public static PageRequest sorted(int page, int size, List<String> sort,
                                     Map<String, String> allowed, Sort defaultSort) {
        List<Sort.Order> orders = new ArrayList<>();
        if (sort != null) {
            for (String token : rejoinDirections(sort)) {
                if (token == null || token.isBlank()) {
                    continue;
                }
                String[] parts = token.split(",", -1);
                if (parts.length > 2) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR);
                }
                String property = allowed.get(parts[0].trim());
                if (property == null) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR);
                }
                Sort.Direction direction = Sort.Direction.ASC;
                if (parts.length == 2) {
                    String d = parts[1].trim();
                    if (d.equalsIgnoreCase("desc")) {
                        direction = Sort.Direction.DESC;
                    } else if (!d.equalsIgnoreCase("asc")) {
                        throw new BusinessException(ErrorCode.VALIDATION_ERROR);
                    }
                }
                orders.add(new Sort.Order(direction, property));
            }
        }
        Sort base = orders.isEmpty() ? defaultSort : Sort.by(orders);
        return of(page, size, withIdTieBreaker(base));
    }

    /**
     * Spring splits a single {@code ?sort=price,desc} parameter on commas when binding a List, so a bare
     * asc/desc token directly after a property token is re-attached to it.
     */
    private static List<String> rejoinDirections(List<String> tokens) {
        List<String> merged = new ArrayList<>();
        for (String token : tokens) {
            String t = token == null ? "" : token.trim();
            boolean direction = t.equalsIgnoreCase("asc") || t.equalsIgnoreCase("desc");
            if (direction && !merged.isEmpty() && !merged.get(merged.size() - 1).contains(",")
                    && !merged.get(merged.size() - 1).isBlank()) {
                merged.set(merged.size() - 1, merged.get(merged.size() - 1) + "," + t);
            } else {
                merged.add(token);
            }
        }
        return merged;
    }

    public static Sort withIdTieBreaker(Sort sort) {
        for (Sort.Order o : sort) {
            if (ID.equals(o.getProperty())) {
                return sort;
            }
        }
        return sort.and(Sort.by(Sort.Order.desc(ID)));
    }
}
