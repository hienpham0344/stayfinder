package io.github.hienpham0344.stayfinder.management.repository;

import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.support.PageableExecutionUtils;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ManagementBookingRepository extends JpaRepository<Booking, UUID> {
    String OWNED_IDS = "select o.bookingId from BookingPartnerOwner o where o.partnerId = :partnerId";
    String OWNED = "exists (select 1 from BookingPartnerOwner o where o.bookingId = b.id and o.partnerId = :partnerId)";

    default Page<Booking> findOwned(UUID partnerId, BookingStatus status, Pageable pageable) {
        if (status == null) {
            List<Booking> rows = sliceOwnedWithoutStatus(partnerId, pageable);
            return PageableExecutionUtils.getPage(rows, pageable, () -> countOwnedAllRollup(partnerId));
        }
        List<Booking> rows = sliceOwnedByStatus(partnerId, status, pageable);
        return PageableExecutionUtils.getPage(rows, pageable,
                () -> countOwnedByStatusRollup(partnerId, status.getValue()));
    }

    @Query("select b from Booking b where " + OWNED)
    List<Booking> sliceOwnedWithoutStatus(@Param("partnerId") UUID partnerId, Pageable pageable);

    @Query("select b from Booking b where " + OWNED + " and b.status = :status")
    List<Booking> sliceOwnedByStatus(@Param("partnerId") UUID partnerId,
                                     @Param("status") BookingStatus status, Pageable pageable);

    @Query(value = "select coalesce(sum(booking_count), 0) from public.operations_booking_rollup "
            + "where is_global = false and scope_id = :partnerId", nativeQuery = true)
    long countOwnedAllRollup(@Param("partnerId") UUID partnerId);

    @Query(value = "select coalesce(sum(booking_count), 0) from public.operations_booking_rollup "
            + "where is_global = false and scope_id = :partnerId and status = :status", nativeQuery = true)
    long countOwnedByStatusRollup(@Param("partnerId") UUID partnerId, @Param("status") String status);

    @Query("select b from Booking b where b.id = :id and " + OWNED)
    Optional<Booking> findOwnedById(@Param("id") UUID id, @Param("partnerId") UUID partnerId);

    default Page<Booking> search(BookingStatus status, UUID userId, Pageable pageable) {
        if (status == null && userId == null) {
            List<Booking> rows = sliceAll(pageable);
            return PageableExecutionUtils.getPage(rows, pageable, this::countAllRollup);
        }
        if (status == null) return searchByUser(userId, pageable);
        if (userId == null) {
            List<Booking> rows = sliceByStatus(status, pageable);
            return PageableExecutionUtils.getPage(rows, pageable, () -> countByStatusRollup(status.getValue()));
        }
        return searchByStatusAndUser(status, userId, pageable);
    }

    @Query("select b from Booking b")
    List<Booking> sliceAll(Pageable pageable);

    @Query("select b from Booking b where b.status = :status")
    List<Booking> sliceByStatus(@Param("status") BookingStatus status, Pageable pageable);

    @Query(value = "select coalesce(sum(booking_count), 0) from public.operations_booking_rollup "
            + "where is_global = true and scope_id = '00000000-0000-0000-0000-000000000000'::uuid", nativeQuery = true)
    long countAllRollup();

    @Query(value = "select coalesce(sum(booking_count), 0) from public.operations_booking_rollup "
            + "where is_global = true and scope_id = '00000000-0000-0000-0000-000000000000'::uuid and status = :status",
            nativeQuery = true)
    long countByStatusRollup(@Param("status") String status);

    @Query("select b from Booking b where b.userId = :userId")
    Page<Booking> searchByUser(@Param("userId") UUID userId, Pageable pageable);

    @Query("select b from Booking b where b.status = :status and b.userId = :userId")
    Page<Booking> searchByStatusAndUser(@Param("status") BookingStatus status, @Param("userId") UUID userId,
                                        Pageable pageable);

    default BookingCounts countsOwned(UUID partnerId, BookingStatus pending,
                                      BookingStatus cancelled, BookingStatus completed) {
        return countsOwnedRollup(partnerId, pending.getValue(), cancelled.getValue(), completed.getValue());
    }

    default BookingCounts countsAll(BookingStatus pending, BookingStatus cancelled, BookingStatus completed) {
        return countsAllRollup(pending.getValue(), cancelled.getValue(), completed.getValue());
    }

    @Query(value = "select coalesce(sum(booking_count), 0) as \"total\", "
            + "coalesce(sum(case when status = :pending then booking_count else 0 end), 0) as \"pendingCount\", "
            + "coalesce(sum(case when status = :cancelled then booking_count else 0 end), 0) as \"cancelledCount\", "
            + "coalesce(sum(case when status = :completed then booking_count else 0 end), 0) as \"completedCount\" "
            + "from public.operations_booking_rollup where is_global = false and scope_id = :partnerId",
            nativeQuery = true)
    BookingCounts countsOwnedRollup(@Param("partnerId") UUID partnerId, @Param("pending") String pending,
                                    @Param("cancelled") String cancelled, @Param("completed") String completed);

    @Query(value = "select coalesce(sum(booking_count), 0) as \"total\", "
            + "coalesce(sum(case when status = :pending then booking_count else 0 end), 0) as \"pendingCount\", "
            + "coalesce(sum(case when status = :cancelled then booking_count else 0 end), 0) as \"cancelledCount\", "
            + "coalesce(sum(case when status = :completed then booking_count else 0 end), 0) as \"completedCount\" "
            + "from public.operations_booking_rollup "
            + "where is_global = true and scope_id = '00000000-0000-0000-0000-000000000000'::uuid",
            nativeQuery = true)
    BookingCounts countsAllRollup(@Param("pending") String pending,
                                  @Param("cancelled") String cancelled, @Param("completed") String completed);

    interface BookingCounts {
        Long getTotal();
        Long getPendingCount();
        Long getCancelledCount();
        Long getCompletedCount();
    }
}
