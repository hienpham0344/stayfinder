package io.github.hienpham0344.stayfinder.partner.repository;

import io.github.hienpham0344.stayfinder.partner.entity.PartnerEvidence;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;

public interface EvidenceRepository extends JpaRepository<PartnerEvidence, UUID> {}
