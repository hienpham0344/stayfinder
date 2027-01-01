package io.github.hienpham0344.stayfinder.partner.entity;

import jakarta.persistence.*;
import lombok.*;
import java.util.UUID;

@Entity @Table(name="partner_evidence")
@Getter @NoArgsConstructor @AllArgsConstructor
public class PartnerEvidence {
    @Id private UUID id;
    @Column(columnDefinition="text") private String certificate;
    @Column(columnDefinition="text") private String photo;
}
