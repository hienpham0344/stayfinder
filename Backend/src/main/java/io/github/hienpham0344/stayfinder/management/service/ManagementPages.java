package io.github.hienpham0344.stayfinder.management.service;

import io.github.hienpham0344.stayfinder.common.validation.Paging;
import org.springframework.data.domain.PageRequest;

public final class ManagementPages {
    private ManagementPages() { }

    public static PageRequest of(int page, int size) {
        return Paging.newest(page, size);
    }
}
