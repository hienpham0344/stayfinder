package io.github.hienpham0344.stayfinder.payment.repository;

import io.github.hienpham0344.stayfinder.payment.entity.PaymentAnomaly;
import org.springframework.data.repository.Repository;

import java.util.Optional;
import java.util.UUID;

/** An incoming transfer may now also have several stay refund cases. */
public interface TransferCaseRepository extends Repository<PaymentAnomaly, UUID> {
    Optional<PaymentAnomaly> findFirstByTransferIdOrderByCreatedAtAscIdAsc(UUID transferId);
}
