package io.github.hienpham0344.stayfinder.rewards.repository;

import java.util.UUID;

public interface RewardOutboxClaim {
    UUID getBookingId();
    Integer getAttempt();
}
