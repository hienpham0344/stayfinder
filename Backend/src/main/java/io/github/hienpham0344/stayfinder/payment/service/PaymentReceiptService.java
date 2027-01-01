package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.booking.dto.BookingResponse;
import io.github.hienpham0344.stayfinder.booking.service.BookingService;
import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentRefund;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentReceiptRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.user.service.UserService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.Locale;
import java.util.UUID;

@Service
public class PaymentReceiptService {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss")
            .withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private final BookingService bookings;
    private final UserService users;
    private final PaymentRepository payments;
    private final PaymentReceiptRepository ledger;
    private final Clock clock;

    public PaymentReceiptService(BookingService bookings, UserService users, PaymentRepository payments,
                                 PaymentReceiptRepository ledger, Clock clock) {
        this.bookings = bookings;
        this.users = users;
        this.payments = payments;
        this.ledger = ledger;
        this.clock = clock;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public String generate(UUID bookingId) {
        // BookingService.get scopes the lookup to the authenticated owner for every role.
        BookingResponse booking = bookings.get(bookingId);
        var owner = users.getCurrentUser();
        if (!owner.id().equals(booking.userId())) throw new BusinessException(ErrorCode.BOOKING_NOT_FOUND);

        var settled = payments.findByBookingId(bookingId).stream()
                .filter(p -> p.getStatus() == PaymentStatus.SUCCESS || p.getStatus() == PaymentStatus.REFUNDED)
                .sorted(Comparator.comparing(Payment::getId)).toList();
        var transfers = ledger.transfers(bookingId);
        if (settled.isEmpty() && transfers.isEmpty()) throw new BusinessException(ErrorCode.PAYMENT_NOT_FOUND);

        StringBuilder out = new StringBuilder("StayFinder · BIÊN LAI THANH TOÁN\nKhông phải hóa đơn thuế\n");
        out.append("Ngày xuất (giờ Việt Nam): ").append(TIME.format(clock.instant()))
                .append("\nMã đặt phòng: ").append(bookingId).append(" · ").append(booking.status())
                .append("\nNgười đặt: ").append(clean(owner.fullName())).append('\n');
        for (var stay : booking.details()) {
            out.append('\n').append(clean(stay.accommodationName())).append(" · ").append(clean(stay.roomName()))
                    .append('\n').append(stay.checkInDate()).append(" → ").append(stay.checkOutDate())
                    .append(" · ").append(stay.quantity()).append(" phòng");
            if (stay.guests() != null) out.append(" · ").append(stay.guests()).append(" khách");
            out.append(" · ").append(money(stay.subtotal())).append('\n');
        }
        out.append("\nTạm tính: ").append(money(booking.subtotal())).append("\nGiảm khuyến mãi");
        if (booking.promotionCode() != null) out.append(" (").append(clean(booking.promotionCode())).append(')');
        out.append(": ").append(money(booking.promotionDiscountAmount()))
                .append("\nGiảm từ phần thưởng: ").append(money(booking.rewardDiscountAmount()))
                .append("\nTổng giảm: ").append(money(booking.discountAmount()))
                .append("\nTổng tiền đặt phòng: ").append(money(booking.totalPrice())).append("\n\nTHANH TOÁN\n");

        BigDecimal received = BigDecimal.ZERO;
        for (var t : transfers) {
            received = received.add(t.amount());
            out.append("Chuyển khoản ").append(t.transferId()).append(" · ").append(TIME.format(t.received()))
                    .append("\n  Nhận: ").append(money(t.amount())).append(" · Áp dụng: ").append(money(t.applied()))
                    .append("\n  Mã thanh toán: ").append(t.paymentId()).append('\n');
        }
        for (Payment payment : settled) {
            out.append(payment.getId()).append(" · ").append(payment.getStatus()).append(" · ")
                    .append(money(payment.getAmount())).append('\n');
            // Older successful payments can predate the transfer ledger.
            if (transfers.stream().noneMatch(t -> t.paymentId().equals(payment.getId()) && t.applied().signum() > 0)) {
                received = received.add(payment.getAmount());
            }
        }
        out.append("\nHOÀN TIỀN\n");
        BigDecimal refunded = BigDecimal.ZERO;
        for (var refund : ledger.refunds(bookingId)) {
            out.append(refund.status()).append(" · ").append(money(refund.amount()))
                    .append(" · ").append(refund.transferId() == null ? refund.paymentId() : refund.transferId());
            if (PaymentRefund.SUCCEEDED.equals(refund.status())) {
                refunded = refunded.add(refund.amount());
                out.append(" · ").append(TIME.format(refund.settled()));
            }
            out.append('\n');
        }
        return out.append("\nTổng đã nhận: ").append(money(received))
                .append("\nĐã hoàn: ").append(money(refunded))
                .append("\nThực nhận sau hoàn: ").append(money(received.subtract(refunded))).append('\n').toString();
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? "—" : value.replaceAll("[\\p{C}\\p{Zl}\\p{Zp}]", " ").trim();
    }

    private static String money(BigDecimal amount) {
        return String.format(Locale.US, "%,d VND", amount.toBigIntegerExact()).replace(',', '.');
    }
}
