package io.github.hienpham0344.stayfinder.payment.settlement;

import io.github.hienpham0344.stayfinder.audit.service.AuditService;
import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;

@Service
public class SettlementService {
    private final SettlementRepository repository;
    private final BookingPolicy policy;
    private final AuditService audit;
    private final BigDecimal percent;

    public SettlementService(SettlementRepository repository, BookingPolicy policy, AuditService audit,
                             @Value("${stayfinder.settlement.commission-percent:10}") BigDecimal percent) {
        if (percent.signum() < 0 || percent.compareTo(BigDecimal.valueOf(100)) > 0 || percent.scale() > 4) {
            throw new IllegalArgumentException("Commission must be 0–100 percent with at most four decimal places");
        }
        this.repository = repository;
        this.policy = policy;
        this.audit = audit;
        this.percent = percent;
    }

    private YearMonth period(String value) {
        try {
            YearMonth month = YearMonth.parse(value);
            if (month.getYear() >= 1 && month.getYear() <= 9999) return month;
        } catch (DateTimeParseException ignored) {
            // Return the same validation error for malformed and out-of-range dates.
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR);
    }

    @Transactional(readOnly = true)
    public List<SettlementView> monthly(String value, UUID partner) {
        YearMonth month = period(value);
        var rows = new LinkedHashMap<UUID, SettlementView>();
        for (var revenue : repository.revenue(month, partner)) {
            rows.put(revenue.partnerId(), preview(month, revenue));
        }
        // A recorded transfer always retains its original figures, including commission.
        for (var paid : repository.recorded(month, partner)) rows.put(paid.partnerId(), paid);
        return List.copyOf(rows.values());
    }

    private SettlementView preview(YearMonth month, SettlementRepository.Revenue row) {
        BigDecimal net = row.gross().subtract(row.refunds());
        BigDecimal fee = net.multiply(percent).movePointLeft(2).setScale(0, RoundingMode.HALF_UP);
        BigDecimal payout = net.subtract(fee);
        String status = row.pending() ? "REFUND_PENDING" : payout.signum() <= 0 ? "ZERO"
                : month.isBefore(YearMonth.from(policy.today())) ? "READY" : "OPEN";
        return new SettlementView(row.partnerId(), row.name(), month.toString(), row.count(), row.gross(),
                row.refunds(), percent, fee, payout, status, null, null, null);
    }

    @Transactional
    public SettlementView record(String value, UUID partner, UUID actor, PayoutRequest request) {
        try {
            URI url = URI.create(request.proofUrl());
            if (!"https".equals(url.getScheme()) || url.getHost() == null || url.getUserInfo() != null) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException e) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        YearMonth month = period(value);
        repository.lockBookings(month, partner);
        var row = monthly(value, partner).stream().findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (!"READY".equals(row.status()) || row.payout().compareTo(request.expectedPayout()) != 0) {
            throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
        }
        var paid = new SettlementView(partner, row.partnerName(), row.month(), row.detailCount(), row.gross(),
                row.refunds(), percent, row.commission(), row.payout(), "PAID", request.transferReference(),
                request.proofUrl(), policy.now());
        UUID id = UUID.randomUUID();
        if (!repository.insert(id, actor, paid)) throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE);
        audit.record(actor, "PARTNER_PAYOUT_RECORDED", "PARTNER_SETTLEMENT", id,
                "partner=" + partner + " month=" + month + " VND=" + paid.payout() + " ref=" + paid.transferReference());
        return paid;
    }
}
