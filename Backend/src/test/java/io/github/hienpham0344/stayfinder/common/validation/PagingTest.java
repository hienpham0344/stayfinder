package io.github.hienpham0344.stayfinder.common.validation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.management.service.ManagementPages;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

class PagingTest {
    private static final Map<String, String> ALLOWED = Map.of("price", "basePrice", "id", "id");
    private static final Sort DEFAULT = Sort.by(Sort.Order.desc("createdAt"));

    private static void assertValidation(Runnable r) {
        assertEquals(ErrorCode.VALIDATION_ERROR, assertThrows(BusinessException.class, r::run).getErrorCode());
    }

    @Test
    void clampsPageAndSize() {
        assertEquals(0, Paging.newest(-5, 20).getPageNumber());
        assertEquals(1, Paging.newest(0, 0).getPageSize());
        assertEquals(1, Paging.newest(0, -9).getPageSize());
        assertEquals(100, Paging.newest(0, 1000).getPageSize());
        assertEquals(100, Paging.newest(0, Integer.MAX_VALUE).getPageSize());
    }

    @Test
    void newestSortsCreatedAtThenId() {
        assertEquals(Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")), Paging.newest(0, 20).getSort());
        assertEquals(Paging.newest(2, 5), ManagementPages.of(2, 5));
    }

    @Test
    void maxOffsetBoundary() {
        assertEquals(100, Paging.newest(100, 100).getPageNumber());
        assertValidation(() -> Paging.newest(101, 100));
        assertValidation(() -> Paging.newest(501, 20));
        assertEquals(500, Paging.newest(500, 20).getPageNumber());
    }

    @Test
    void maxOffsetIsOverflowSafe() {
        assertValidation(() -> Paging.newest(Integer.MAX_VALUE, 100));
        assertValidation(() -> Paging.newest(Integer.MAX_VALUE, 1));
        assertValidation(() -> Paging.of(Integer.MAX_VALUE, Integer.MAX_VALUE));
        assertValidation(() -> Paging.newest(43_000_000, 100));
    }

    @Test
    void sortedUsesDefaultWhenAbsentAndAddsTieBreaker() {
        PageRequest r = Paging.sorted(0, 20, null, ALLOWED, DEFAULT);
        assertEquals(Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")), r.getSort());
        assertEquals(r.getSort(), Paging.sorted(0, 20, List.of(" "), ALLOWED, DEFAULT).getSort());
    }

    @Test
    void sortedMapsAliasAndDirection() {
        PageRequest r = Paging.sorted(0, 20, List.of("price,desc"), ALLOWED, DEFAULT);
        assertEquals(Sort.by(Sort.Order.desc("basePrice"), Sort.Order.desc("id")), r.getSort());
        assertEquals(Sort.Direction.ASC,
                Paging.sorted(0, 20, List.of("price"), ALLOWED, DEFAULT).getSort().getOrderFor("basePrice").getDirection());
    }

    @Test
    void explicitIdSortIsNotDuplicated() {
        Sort s = Paging.sorted(0, 20, List.of("id,asc"), ALLOWED, DEFAULT).getSort();
        assertEquals(Sort.by(Sort.Order.asc("id")), s);
    }

    @Test
    void rejectsUnknownAndInjectionSorts() {
        for (String bad : List.of("password", "price; DROP TABLE users", "price,desc,asc", "basePrice",
                "price,sideways", "(select 1)", "price desc", "createdAt")) {
            assertValidation(() -> Paging.sorted(0, 20, List.of(bad), ALLOWED, DEFAULT));
        }
    }

    @Test
    void sortedStillEnforcesBounds() {
        assertValidation(() -> Paging.sorted(Integer.MAX_VALUE, 100, null, ALLOWED, DEFAULT));
        assertEquals(100, Paging.sorted(0, 500, null, ALLOWED, DEFAULT).getPageSize());
    }

    @Test
    void commaSplitDirectionIsRejoinedToItsProperty() {
        // Spring binds ?sort=price,desc&sort=id,asc into [price, desc, id, asc]
        assertEquals(Sort.by(Sort.Order.desc("basePrice"), Sort.Order.asc("id")),
                Paging.sorted(0, 10, List.of("price", "desc", "id", "asc"), ALLOWED, DEFAULT).getSort());
        assertValidation(() -> Paging.sorted(0, 10, List.of("nonExistentProp", "desc"), ALLOWED, DEFAULT));
        assertValidation(() -> Paging.sorted(0, 10, List.of("desc"), ALLOWED, DEFAULT));
    }
}
