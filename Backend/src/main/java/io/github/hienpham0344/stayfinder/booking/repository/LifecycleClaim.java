package io.github.hienpham0344.stayfinder.booking.repository;

import java.util.UUID;

/** Row claimed by the lifecycle scheduler; {@code attempt} is the already-incremented attempt number. */
public interface LifecycleClaim {
    UUID getId();
    Integer getAttempt();
}
