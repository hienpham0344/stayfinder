package io.github.hienpham0344.stayfinder.booking;
import io.github.hienpham0344.stayfinder.booking.entity.*;
import io.github.hienpham0344.stayfinder.booking.repository.*;
import io.github.hienpham0344.stayfinder.booking.service.*;
import io.github.hienpham0344.stayfinder.common.enums.*;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.rewards.service.BookingRewards;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class BookingLifecycleServiceTest {
    private final BookingRepository bookings=mock(BookingRepository.class);
    private final BookingDetailRepository details=mock(BookingDetailRepository.class);
    private final PaymentRepository payments=mock(PaymentRepository.class);
    private final BookingRewards rewards=mock(BookingRewards.class);
    private final Instant now=Instant.parse("2030-06-01T05:00:00Z");
    private final BookingPolicy policy=new BookingPolicy(Clock.fixed(now,ZoneOffset.UTC),15,"Asia/Ho_Chi_Minh","12:00");
    private final StayRepository stays = mock(StayRepository.class);
    private final BookingLifecycleService service=new BookingLifecycleService(bookings,details,payments,rewards,policy,
            mock(io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions.class), null, null, stays);
    @Test void expiredPendingBookingReleasesVoucherAndIsIdempotent() {
        Booking b=booking(BookingStatus.PENDING);b.setExpiresAt(now);service.expire(b.getId());service.expire(b.getId());
        assertEquals(BookingStatus.CANCELLED,b.getStatus());assertEquals("EXPIRED",b.getCancellationReason());verify(rewards,times(1)).release(b.getId());
    }
    @Test void completingPaidStayAwardsOnceUsingNetPaidAmount() {
        Booking b=booking(BookingStatus.CONFIRMED);BookingDetail d=checkedOut();d.setCheckOutDate(LocalDate.of(2030,6,1));
        when(details.findByBookingId(b.getId())).thenReturn(List.of(d));Payment p=new Payment();p.setStatus(PaymentStatus.SUCCESS);p.setAmount(b.getTotalPrice());
        when(payments.findByBookingId(b.getId())).thenReturn(List.of(p));service.complete(b.getId());service.complete(b.getId());
        assertEquals(BookingStatus.COMPLETED,b.getStatus());verify(rewards,times(1)).enqueueCompleted(b.getUserId(),b.getId(),b.getTotalPrice());verify(rewards,never()).earnCompleted(any(),any(),any());
    }
    @Test void confirmedBookingWithoutMatchingSuccessfulPaymentCannotMintPoints() {
        Booking b=booking(BookingStatus.CONFIRMED);BookingDetail d=checkedOut();d.setCheckOutDate(LocalDate.of(2030,6,1));
        when(details.findByBookingId(b.getId())).thenReturn(List.of(d));service.complete(b.getId());
        assertEquals(BookingStatus.CONFIRMED,b.getStatus());verifyNoInteractions(rewards);
    }
    @Test void cancellingFailsOnlyPendingPaymentsInIdOrder() {
        Booking b=booking(BookingStatus.PENDING);b.setExpiresAt(now);
        Payment p1=pay(PaymentStatus.PENDING,new UUID(0,2)),p2=pay(PaymentStatus.PENDING,new UUID(0,1)),ok=pay(PaymentStatus.SUCCESS,new UUID(0,3));
        when(payments.findByBookingId(b.getId())).thenReturn(List.of(p1,ok,p2));
        assertTrue(service.expire(b.getId()));
        assertEquals(PaymentStatus.FAILED,p1.getStatus());assertEquals(PaymentStatus.FAILED,p2.getStatus());assertEquals(PaymentStatus.SUCCESS,ok.getStatus());
        org.mockito.ArgumentCaptor<List<Payment>> c=org.mockito.ArgumentCaptor.forClass(List.class);verify(payments).saveAll(c.capture());
        assertEquals(List.of(p2,p1),c.getValue());
    }
    @Test void deferredBookingIsNotCompletedUntilDeferralPasses() {
        Booking b=booking(BookingStatus.CONFIRMED);b.setCompletionDeferredUntil(now.plusSeconds(3600));
        BookingDetail d=checkedOut();d.setCheckOutDate(LocalDate.of(2030,6,1));when(details.findByBookingId(b.getId())).thenReturn(List.of(d));
        Payment p=pay(PaymentStatus.SUCCESS,UUID.randomUUID());p.setAmount(b.getTotalPrice());when(payments.findByBookingId(b.getId())).thenReturn(List.of(p));
        assertFalse(service.complete(b.getId()));assertEquals(BookingStatus.CONFIRMED,b.getStatus());verifyNoInteractions(rewards);
        b.setCompletionDeferredUntil(now);assertTrue(service.complete(b.getId()));
    }
    @Test void deferralIsBoundedTo24HoursPastOriginalCheckoutCutoffAndChecksLeaseToken() {
        Booking b=booking(BookingStatus.CONFIRMED);UUID actor=UUID.randomUUID();
        BookingDetail d=checkedOut();d.setCheckOutDate(LocalDate.of(2030,6,1));
        when(details.findByBookingId(b.getId())).thenReturn(List.of(d));
        assertThrows(RuntimeException.class,()->service.deferCompletion(b.getId(),actor,now.plus(Duration.ofHours(25)),"late"));
        when(bookings.save(b)).thenReturn(b);
        service.deferCompletion(b.getId(),actor,now.plus(Duration.ofHours(2)),"guest extended");
        assertEquals(now.plus(Duration.ofHours(2)),b.getCompletionDeferredUntil());assertEquals(actor,b.getCompletionDeferredBy());

        // Rolling deferral 23h later must NOT extend past originalCheckoutCutoff (2030-06-01T05:00Z) + 24h = 2030-06-02T05:00Z
        Instant later = now.plus(Duration.ofHours(23));
        BookingLifecycleService laterService = new BookingLifecycleService(bookings, details, payments, rewards,
                new BookingPolicy(Clock.fixed(later, ZoneOffset.UTC), 15, "Asia/Ho_Chi_Minh", "12:00"),
                mock(io.github.hienpham0344.stayfinder.promotion.service.BookingPromotions.class), null, null, stays);
        assertThrows(RuntimeException.class, () -> laterService.deferCompletion(
                b.getId(), actor, later.plus(Duration.ofHours(2)), "rolling infinite deferral attempt"));

        // Mismatched worker lease claimToken must abort expire/complete without mutating state
        Booking leased = booking(BookingStatus.PENDING);
        leased.setExpiresAt(now);
        assertFalse(service.expire(leased.getId(), UUID.randomUUID()));
        assertEquals(BookingStatus.PENDING, leased.getStatus());
    }
    @Test void mixedStayAwardsOnlyCheckedOutNetAmount() {
        Booking b = booking(BookingStatus.CONFIRMED);
        BookingDetail out = checkedOut(), absent = checkedOut(), cancelled = checkedOut();
        absent.setStayStatus("ABSENT");
        cancelled.setStayStatus("CANCELLED");
        when(details.findByBookingId(b.getId())).thenReturn(List.of(out, absent, cancelled));
        Payment payment = pay(PaymentStatus.SUCCESS, UUID.randomUUID());
        payment.setAmount(b.getTotalPrice());
        when(payments.findByBookingId(b.getId())).thenReturn(List.of(payment));
        when(stays.reserved(payment.getId())).thenReturn(BigDecimal.valueOf(330000));
        assertTrue(service.complete(b.getId()));
        verify(rewards).enqueueCompleted(b.getUserId(), b.getId(), BigDecimal.valueOf(330000));
    }

    @Test void expectedAndInCannotEarnAndAbsentFinishesWithoutPoints() {
        Booking b = booking(BookingStatus.CONFIRMED);
        BookingDetail d = checkedOut();
        when(details.findByBookingId(b.getId())).thenReturn(List.of(d));
        Payment payment = pay(PaymentStatus.SUCCESS, UUID.randomUUID());
        payment.setAmount(b.getTotalPrice());
        when(payments.findByBookingId(b.getId())).thenReturn(List.of(payment));
        d.setStayStatus("EXPECTED");
        assertFalse(service.complete(b.getId()));
        d.setStayStatus("IN");
        assertFalse(service.complete(b.getId()));
        d.setStayStatus("ABSENT");
        assertTrue(service.complete(b.getId()));
        verifyNoInteractions(rewards);
    }

    private BookingDetail checkedOut() {
        BookingDetail d = new BookingDetail();
        d.setId(UUID.randomUUID());
        d.setSubtotal(BigDecimal.valueOf(990000));
        d.setStayStatus("OUT");
        when(stays.reserved(any())).thenReturn(BigDecimal.ZERO);
        return d;
    }

    private Payment pay(PaymentStatus s,UUID id) { Payment p=new Payment();p.setId(id);p.setStatus(s);p.setAmount(BigDecimal.TEN);return p; }
    private Booking booking(BookingStatus status) {
        Booking b=new Booking();b.setId(UUID.randomUUID());b.setUserId(UUID.randomUUID());b.setStatus(status);b.setTotalPrice(new BigDecimal("990000"));
        when(bookings.findForPaymentUpdate(b.getId())).thenReturn(Optional.of(b));return b;
    }
}
