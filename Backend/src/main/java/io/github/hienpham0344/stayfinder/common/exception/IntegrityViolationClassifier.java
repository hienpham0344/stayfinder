package io.github.hienpham0344.stayfinder.common.exception;

import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;

import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

/**
 * Maps database integrity failures to public error codes using PostgreSQL SQLState and a
 * verified constraint allowlist. Anything unmapped is treated as a server defect.
 */
public final class IntegrityViolationClassifier {
    static final Set<String> UNIQUE_CONSTRAINTS = Set.of(
            "uq_users_email_normalized", "uq_favorites_user_accommodation",
            "uq_reviews_booking_user", "uq_payments_transaction_id",
            "uq_payment_refunds_reference", "uq_bookings_user_active_promotion",
            "uq_reward_vouchers_booking_id");
    static final Set<String> FOREIGN_KEY_CONSTRAINTS = Set.of(
            "bookings_user_id_fkey", "bookings_promotion_id_fkey", "bookings_voucher_id_fkey",
            "room_accommodation_id_fkey", "room_snapshot_room_id_fkey",
            "booking_details_booking_id_fkey", "fk_booking_details_snapshot_room",
            "favorites_accommodation_id_fkey", "reviews_booking_id_fkey",
            "reviews_accommodation_id_fkey", "payments_booking_id_fkey");
    static final Set<String> CHECK_CONSTRAINTS = Set.of(
            "reviews_rating_check", "ck_room_capacity", "ck_room_price_positive",
            "ck_booking_details_dates", "ck_booking_details_quantity", "ck_booking_details_guests",
            "ck_bookings_discount_range", "ck_bookings_total_positive",
            "ck_payments_amount_nonneg", "ck_payments_status");
    static final String ROOM_CLAIM_CONSTRAINT = "ex_booking_detail_room_stay_claim";

    private IntegrityViolationClassifier() {
    }

    public record Details(String sqlState, String constraint) { }

    /** @return the public mapping, or empty when the failure is unmapped/ambiguous (HTTP 500). */
    public static Optional<ErrorCode> classify(Throwable throwable) {
        Details details = details(throwable);
        if (details == null || details.sqlState() == null) return Optional.empty();
        String constraint = details.constraint();
        if (constraint == null) return Optional.empty();
        return switch (details.sqlState()) {
            case "23505" -> "uq_bookings_user_active_promotion".equals(constraint)
                    ? Optional.of(ErrorCode.PROMOTION_NOT_AVAILABLE)
                    : UNIQUE_CONSTRAINTS.contains(constraint)
                    ? Optional.of(ErrorCode.DUPLICATE_RESOURCE) : Optional.empty();
            case "23503" -> FOREIGN_KEY_CONSTRAINTS.contains(constraint)
                    ? Optional.of(ErrorCode.RESOURCE_CONFLICT) : Optional.empty();
            case "23514" -> CHECK_CONSTRAINTS.contains(constraint)
                    ? Optional.of(ErrorCode.VALIDATION_ERROR) : Optional.empty();
            case "23P01" -> ROOM_CLAIM_CONSTRAINT.equals(constraint)
                    ? Optional.of(ErrorCode.ROOM_NOT_AVAILABLE) : Optional.empty();
            default -> Optional.empty();
        };
    }

    /** Finds the first PSQLException in the cause chain (cycle-safe). */
    public static Details details(Throwable throwable) {
        Set<Throwable> seen = new HashSet<>();
        for (Throwable current = throwable; current != null && seen.add(current); current = current.getCause()) {
            if (current instanceof PSQLException psql) {
                ServerErrorMessage server = psql.getServerErrorMessage();
                return new Details(psql.getSQLState(), server == null ? null : server.getConstraint());
            }
        }
        return null;
    }
}
