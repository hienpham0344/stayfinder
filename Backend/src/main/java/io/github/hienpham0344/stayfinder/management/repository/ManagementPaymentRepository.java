package io.github.hienpham0344.stayfinder.management.repository;

import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.support.PageableExecutionUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ManagementPaymentRepository extends JpaRepository<Payment, UUID> {
    String OWNED = "exists (select 1 from BookingPartnerOwner o "
            + "where o.bookingId = p.bookingId and o.partnerId = :partnerId)";

    default Page<Payment> findOwned(UUID partnerId, PaymentStatus status, UUID bookingId, Pageable pageable) {
        // Keep optional predicates out of prepared SQL so PostgreSQL can use a specific plan.
        if (bookingId == null && status == null) {
            List<Payment> rows = sliceOwnedWithoutFilters(partnerId, pageable);
            return PageableExecutionUtils.getPage(rows, pageable, () -> countOwnedAllRollup(partnerId));
        }
        if (bookingId == null) {
            List<Payment> rows = sliceOwnedByStatus(partnerId, status, pageable);
            return PageableExecutionUtils.getPage(rows, pageable,
                    () -> countOwnedByStatusRollup(partnerId, status.getValue()));
        }
        if (status == null) return findOwnedByBooking(partnerId, bookingId, pageable);
        return findOwnedByBookingAndStatus(partnerId, bookingId, status, pageable);
    }

    @Query("select p from Payment p where " + OWNED)
    List<Payment> sliceOwnedWithoutFilters(@Param("partnerId") UUID partnerId, Pageable pageable);

    @Query("select p from Payment p where " + OWNED + " and p.status = :status")
    List<Payment> sliceOwnedByStatus(@Param("partnerId") UUID partnerId,
                                     @Param("status") PaymentStatus status, Pageable pageable);

    @Query(value = "select coalesce(sum(payment_count), 0) from public.operations_payment_rollup "
            + "where is_global = false and scope_id = :partnerId", nativeQuery = true)
    long countOwnedAllRollup(@Param("partnerId") UUID partnerId);

    @Query(value = "select coalesce(sum(payment_count), 0) from public.operations_payment_rollup "
            + "where is_global = false and scope_id = :partnerId and status = :status", nativeQuery = true)
    long countOwnedByStatusRollup(@Param("partnerId") UUID partnerId, @Param("status") String status);

    @Query("select p from Payment p where " + OWNED + " and p.bookingId = :bookingId")
    Page<Payment> findOwnedByBooking(@Param("partnerId") UUID partnerId, @Param("bookingId") UUID bookingId,
                                     Pageable pageable);

    @Query("select p from Payment p where " + OWNED + " and p.bookingId = :bookingId and p.status = :status")
    Page<Payment> findOwnedByBookingAndStatus(@Param("partnerId") UUID partnerId,
                                              @Param("bookingId") UUID bookingId,
                                              @Param("status") PaymentStatus status, Pageable pageable);

    @Query("select p from Payment p where p.id = :id and " + OWNED)
    Optional<Payment> findOwnedById(@Param("id") UUID id, @Param("partnerId") UUID partnerId);

    default Page<Payment> search(PaymentStatus status, UUID bookingId, Pageable pageable) {
        if (bookingId == null && status == null) {
            List<Payment> rows = sliceAll(pageable);
            return PageableExecutionUtils.getPage(rows, pageable, this::countAllRollup);
        }
        if (bookingId == null) {
            List<Payment> rows = sliceByStatus(status, pageable);
            return PageableExecutionUtils.getPage(rows, pageable, () -> countByStatusRollup(status.getValue()));
        }
        if (status == null) return searchByBooking(bookingId, pageable);
        return searchByBookingAndStatus(bookingId, status, pageable);
    }

    @Query("select p from Payment p")
    List<Payment> sliceAll(Pageable pageable);

    @Query("select p from Payment p where p.status = :status")
    List<Payment> sliceByStatus(@Param("status") PaymentStatus status, Pageable pageable);

    @Query(value = "select coalesce(sum(payment_count), 0) from public.operations_payment_rollup "
            + "where is_global = true and scope_id = '00000000-0000-0000-0000-000000000000'::uuid", nativeQuery = true)
    long countAllRollup();

    @Query(value = "select coalesce(sum(payment_count), 0) from public.operations_payment_rollup "
            + "where is_global = true and scope_id = '00000000-0000-0000-0000-000000000000'::uuid and status = :status",
            nativeQuery = true)
    long countByStatusRollup(@Param("status") String status);

    @Query("select p from Payment p where p.bookingId = :bookingId")
    Page<Payment> searchByBooking(@Param("bookingId") UUID bookingId, Pageable pageable);

    @Query("select p from Payment p where p.bookingId = :bookingId and p.status = :status")
    Page<Payment> searchByBookingAndStatus(@Param("bookingId") UUID bookingId,
                                           @Param("status") PaymentStatus status, Pageable pageable);

    default BigDecimal receivedRevenueOwned(UUID partnerId, PaymentStatus success) {
        return receivedRevenueOwnedRollup(partnerId, success.getValue());
    }

    default BigDecimal receivedRevenueAll(PaymentStatus success) {
        return receivedRevenueAllRollup(success.getValue());
    }

    @Query(value = "select coalesce(sum(total_amount), 0) from public.operations_payment_rollup "
            + "where is_global = false and scope_id = :partnerId and status = :success", nativeQuery = true)
    BigDecimal receivedRevenueOwnedRollup(@Param("partnerId") UUID partnerId, @Param("success") String success);

    @Query(value = "select coalesce(sum(total_amount), 0) from public.operations_payment_rollup "
            + "where is_global = true and scope_id = '00000000-0000-0000-0000-000000000000'::uuid and status = :success",
            nativeQuery = true)
    BigDecimal receivedRevenueAllRollup(@Param("success") String success);
}
