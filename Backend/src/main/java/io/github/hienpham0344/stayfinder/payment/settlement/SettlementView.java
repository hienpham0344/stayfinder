package io.github.hienpham0344.stayfinder.payment.settlement;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record SettlementView(UUID partnerId, String partnerName, String month, int detailCount,
                             BigDecimal gross, BigDecimal refunds, BigDecimal commissionPercent,
                             BigDecimal commission, BigDecimal payout, String status,
                             String transferReference, String proofUrl, Instant recordedAt) {}
