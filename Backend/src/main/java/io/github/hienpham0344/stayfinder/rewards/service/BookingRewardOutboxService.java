package io.github.hienpham0344.stayfinder.rewards.service;

import io.github.hienpham0344.stayfinder.rewards.entity.BookingRewardOutbox;
import io.github.hienpham0344.stayfinder.rewards.repository.BookingRewardOutboxRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.UUID;

/** Admin operations for quarantined reward outbox rows (Wave 3 AdminJobService). */
@Service
public class BookingRewardOutboxService {
    private final BookingRewardOutboxRepository outbox;
    public BookingRewardOutboxService(BookingRewardOutboxRepository outbox) { this.outbox = outbox; }
    @Transactional(readOnly = true)
    public Page<BookingRewardOutbox> listQuarantined(Pageable pageable) { return outbox.findQuarantined(pageable); }
    /** @return true if a quarantined row was reset to PENDING for immediate retry. */
    @Transactional
    public boolean requeueQuarantined(UUID bookingId) { return outbox.requeueQuarantined(bookingId) > 0; }
}
