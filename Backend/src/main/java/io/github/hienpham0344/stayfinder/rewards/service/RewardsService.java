package io.github.hienpham0344.stayfinder.rewards.service;

import io.github.hienpham0344.stayfinder.rewards.entity.BookingRewardOutbox;
import io.github.hienpham0344.stayfinder.rewards.repository.BookingRewardOutboxRepository;
import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.rewards.dto.RewardDtos;
import io.github.hienpham0344.stayfinder.rewards.entity.*;
import io.github.hienpham0344.stayfinder.rewards.repository.*;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import io.github.hienpham0344.stayfinder.user.entity.User;
import io.github.hienpham0344.stayfinder.user.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

@Service
public class RewardsService implements BookingRewards {
    private final UserRepository users;
    private final RewardCatalogRepository catalog;
    private final RewardVoucherRepository vouchers;
    private final RewardLedgerRepository ledger;
    private final BookingRewardOutboxRepository outbox;
    /** Number.MAX_SAFE_INTEGER: keeps balances exactly representable in JSON numbers on the client. */
    public static final long MAX_SAFE_POINTS = 9_007_199_254_740_991L;
    private final Clock clock;
    private final long earnVndPerPoint;

    public RewardsService(UserRepository users, RewardCatalogRepository catalog, RewardVoucherRepository vouchers,
                          RewardLedgerRepository ledger, BookingRewardOutboxRepository outbox, Clock clock,
                          @Value("${stayfinder.rewards.earn-vnd-per-point:1000}") long earnVndPerPoint) {
        if (earnVndPerPoint < 1) throw new IllegalArgumentException("Rewards earning rate must be positive");
        this.users = users; this.catalog = catalog; this.vouchers = vouchers; this.ledger = ledger; this.outbox = outbox;
        this.clock = clock; this.earnVndPerPoint = earnVndPerPoint;
    }

    @Transactional(readOnly = true)
    public RewardDtos.Account account() {
        User user = users.findById(CurrentUser.require().id()).orElseThrow(() -> error(ErrorCode.USER_NOT_FOUND));
        return new RewardDtos.Account(balance(user), "VND", earnVndPerPoint);
    }

    @Transactional(readOnly = true)
    public Page<RewardDtos.Ledger> history(Pageable page) {
        return ledger.findByUserId(CurrentUser.require().id(), page).map(RewardDtos.Ledger::from);
    }

    @Transactional(readOnly = true)
    public Page<RewardDtos.Voucher> vouchers(Pageable page) {
        return vouchers.findByUserId(CurrentUser.require().id(), page).map(RewardDtos.Voucher::from);
    }

    @Transactional(readOnly = true)
    public Page<RewardDtos.Catalog> catalog(Pageable page) {
        return catalog.findByEnabledTrue(page).map(RewardDtos.Catalog::from);
    }

    @Transactional
    public RewardDtos.Voucher redeem(RewardDtos.Redeem request) {
        UUID userId = CurrentUser.require().id();
        User user = users.lockById(userId).orElseThrow(() -> error(ErrorCode.USER_NOT_FOUND));
        String key = "REDEEM:" + request.idempotencyKey();
        RewardLedger previous = ledger.findByUserIdAndIdempotencyKey(userId, key).orElse(null);
        if (previous != null) {
            RewardVoucher voucher = vouchers.findByIdAndUserId(previous.getSourceId(), userId)
                    .orElseThrow(() -> error(ErrorCode.DUPLICATE_RESOURCE));
            if (!voucher.getCatalogId().equals(request.catalogId())) throw error(ErrorCode.DUPLICATE_RESOURCE);
            return RewardDtos.Voucher.from(voucher);
        }
        RewardCatalog item = catalog.findById(request.catalogId()).filter(RewardCatalog::isEnabled)
                .orElseThrow(() -> error(ErrorCode.VALIDATION_ERROR));
        if (item.getPointsCost() < 1 || balance(user) < item.getPointsCost()) throw error(ErrorCode.VALIDATION_ERROR);
        RewardVoucher voucher = new RewardVoucher();
        voucher.setUserId(userId); voucher.setCatalogId(item.getId()); voucher.setPointsCost(item.getPointsCost());
        voucher.setDiscountAmount(item.getDiscountAmount()); voucher.setMinSpend(item.getMinSpend());
        voucher.setCreatedAt(clock.instant()); voucher.setExpiresAt(clock.instant().plus(Duration.ofDays(item.getValidityDays())));
        voucher = vouchers.save(voucher);
        append(user, -item.getPointsCost(), "REDEMPTION", voucher.getId(), key);
        return RewardDtos.Voucher.from(voucher);
    }

    @Override
    @Transactional(readOnly = true)
    public RewardDtos.Discount preview(UUID voucherId, UUID userId, BigDecimal subtotal) {
        if (voucherId == null) return RewardDtos.Discount.none();
        RewardVoucher voucher = vouchers.findByIdAndUserId(voucherId, userId).orElseThrow(() -> error(ErrorCode.VALIDATION_ERROR));
        validateVoucher(voucher, subtotal);
        return new RewardDtos.Discount(voucher.getId(), voucher.getDiscountAmount(),
                "FIXED_VND;minSpend=" + voucher.getMinSpend().toPlainString() + ";points=" + voucher.getPointsCost());
    }

    private void validateVoucher(RewardVoucher voucher, BigDecimal subtotal) {
        Instant now = clock.instant();
        boolean free = voucher.getStatus() == RewardVoucher.Status.AVAILABLE
                || (voucher.getStatus() == RewardVoucher.Status.RESERVED && voucher.getReservedUntil() != null
                    && !voucher.getReservedUntil().isAfter(now));
        if (!free || !voucher.getExpiresAt().isAfter(now) || subtotal.compareTo(voucher.getMinSpend()) < 0
                || voucher.getDiscountAmount().signum() <= 0 || subtotal.compareTo(voucher.getDiscountAmount()) <= 0) {
            throw error(ErrorCode.VALIDATION_ERROR);
        }
    }

    @Override
    @Transactional
    public RewardDtos.Discount reserve(UUID voucherId, UUID userId, UUID bookingId, BigDecimal subtotal, Instant bookingExpiresAt) {
        if (voucherId == null) return RewardDtos.Discount.none();
        RewardVoucher voucher = vouchers.lockOwned(voucherId, userId).orElseThrow(() -> error(ErrorCode.VALIDATION_ERROR));
        validateVoucher(voucher, subtotal);
        voucher.setStatus(RewardVoucher.Status.RESERVED); voucher.setBookingId(bookingId);
        // A voucher valid at checkout remains reserved for this booking's complete payment window.
        voucher.setReservedUntil(bookingExpiresAt);
        vouchers.save(voucher);
        return new RewardDtos.Discount(voucher.getId(), voucher.getDiscountAmount(),
                "FIXED_VND;minSpend=" + voucher.getMinSpend().toPlainString() + ";points=" + voucher.getPointsCost());
    }

    @Override
    @Transactional
    public void consume(UUID bookingId, UUID expectedVoucherId) {
        if (expectedVoucherId == null) return;
        RewardVoucher voucher = vouchers.lockByBooking(bookingId).filter(v -> expectedVoucherId.equals(v.getId()))
                .orElseThrow(() -> error(ErrorCode.BOOKING_INVALID_STATE));
        if (voucher.getStatus() == RewardVoucher.Status.USED) return;
        if (voucher.getStatus() != RewardVoucher.Status.RESERVED || voucher.getReservedUntil() == null
                || !voucher.getReservedUntil().isAfter(clock.instant())) throw error(ErrorCode.BOOKING_INVALID_STATE);
        voucher.setStatus(RewardVoucher.Status.USED); vouchers.save(voucher);
    }

    @Override
    @Transactional
    public void release(UUID bookingId) {
        vouchers.lockByBooking(bookingId).ifPresent(voucher -> {
            if (voucher.getStatus() != RewardVoucher.Status.RESERVED) return;
            voucher.setStatus(RewardVoucher.Status.AVAILABLE); voucher.setBookingId(null); voucher.setReservedUntil(null);
            vouchers.save(voucher);
        });
    }

    @Override
    @Transactional
    public void releaseConfirmed(UUID bookingId) {
        vouchers.lockByBooking(bookingId).ifPresent(voucher -> {
            if (voucher.getStatus() == RewardVoucher.Status.RESERVED || voucher.getStatus() == RewardVoucher.Status.USED) {
                voucher.setStatus(RewardVoucher.Status.AVAILABLE);
                voucher.setBookingId(null);
                voucher.setReservedUntil(null);
                vouchers.save(voucher);
            }
        });
        outbox.deleteUnprocessedByBookingId(bookingId);
    }

    @Override
    @Transactional
    public void earnCompleted(UUID userId, UUID bookingId, BigDecimal paidAmount) {
        if (paidAmount == null || paidAmount.signum() < 0) throw error(ErrorCode.VALIDATION_ERROR);
        User user = users.lockById(userId).orElseThrow(() -> error(ErrorCode.USER_NOT_FOUND));
        String key = "COMPLETED:" + bookingId;
        if (ledger.findByUserIdAndIdempotencyKey(userId, key).isPresent()) return;
        long points = paidAmount.divideToIntegralValue(BigDecimal.valueOf(earnVndPerPoint)).longValueExact();
        append(user, points, "COMPLETED", bookingId, key);
    }

    @Override
    @Transactional
    public void enqueueCompleted(UUID userId, UUID bookingId, BigDecimal paidAmount) {
        if (paidAmount == null || paidAmount.signum() < 0) throw error(ErrorCode.VALIDATION_ERROR);
        outbox.insertIfAbsent(bookingId, userId, paidAmount, earnVndPerPoint, clock.instant());
    }

    /** Thrown for outbox rows that can never succeed (retrying is pointless); the row is quarantined at once. */
    public static class NonRetryableRewardException extends RuntimeException {
        private final String code;
        public NonRetryableRewardException(String code) { super(code); this.code = code; }
        public String code() { return code; }
    }

    /**
     * Credits one leased outbox row. Lock order: booking_reward_outbox -> users -> reward_ledger.
     * @return false if the lease was lost / row no longer pending (nothing done).
     */
    @Transactional
    public boolean creditOutbox(UUID bookingId, UUID claimToken) {
        BookingRewardOutbox row = outbox.lockClaimed(bookingId, claimToken).orElse(null);
        if (row == null) return false;
        User user = users.lockById(row.getUserId()).orElseThrow(() -> new NonRetryableRewardException("USER_NOT_FOUND"));
        String key = "COMPLETED:" + bookingId;
        if (ledger.findByUserIdAndIdempotencyKey(row.getUserId(), key).isEmpty()) {
            long points = row.getPaidAmount().divideToIntegralValue(BigDecimal.valueOf(row.getEarnVndPerPoint())).longValueExact();
            if (points > MAX_SAFE_POINTS) throw new NonRetryableRewardException("POINTS_CAP_EXCEEDED");
            long newBalance;
            try { newBalance = Math.addExact(balance(user), points); }
            catch (ArithmeticException overflow) { throw new NonRetryableRewardException("POINTS_CAP_EXCEEDED"); }
            if (newBalance > MAX_SAFE_POINTS) throw new NonRetryableRewardException("POINTS_CAP_EXCEEDED");
            write(user, points, newBalance, "COMPLETED", bookingId, key);
        }
        row.setStatus(BookingRewardOutbox.Status.DONE); row.setProcessedAt(clock.instant());
        row.setClaimToken(null); row.setClaimUntil(null); row.setNextRetryAt(null); row.setLastError(null);
        outbox.save(row);
        return true;
    }

    private void append(User user, long delta, String sourceType, UUID sourceId, String key) {
        long newBalance;
        try { newBalance = Math.addExact(balance(user), delta); } catch (ArithmeticException e) { throw error(ErrorCode.VALIDATION_ERROR); }
        if (newBalance < 0 || newBalance > MAX_SAFE_POINTS) throw error(ErrorCode.VALIDATION_ERROR);
        write(user, delta, newBalance, sourceType, sourceId, key);
    }

    private void write(User user, long delta, long newBalance, String sourceType, UUID sourceId, String key) {
        user.setLoyaltyPoints(newBalance); users.save(user);
        RewardLedger entry = new RewardLedger();
        entry.setUserId(user.getId()); entry.setDelta(delta); entry.setBalanceAfter(newBalance);
        entry.setSourceType(sourceType); entry.setSourceId(sourceId); entry.setIdempotencyKey(key); entry.setCreatedAt(clock.instant());
        ledger.save(entry);
    }

    private long balance(User user) { return user.getLoyaltyPoints() == null ? 0L : user.getLoyaltyPoints(); }
    private BusinessException error(ErrorCode code) { return new BusinessException(code); }
}
