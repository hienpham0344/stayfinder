package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentOperations;
import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentView;
import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.dto.CreatePaymentRequest;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentResponse;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.mapper.PaymentMapper;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentMethodRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Value;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import io.github.hienpham0344.stayfinder.common.validation.Paging;
import java.time.Instant;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Autowired;
import java.util.UUID;

@Service
public class PaymentServiceImpl implements PaymentService {
    private final PaymentRepository paymentRepository;
    private final PaymentMethodRepository paymentMethodRepository;
    private final BookingPaymentOperations bookingPaymentOperations;
    private final PaymentMapper mapper;
    private final String receivingAccountNumber;
    private final String receivingBankCode;
    private final String webhookSecret;
    private final boolean reconciliationEnabled;
    private final String reconciliationMode;
    private final String sepayApiToken;
    private final Clock clock;

    public PaymentServiceImpl(PaymentRepository paymentRepository, PaymentMethodRepository paymentMethodRepository,
                              BookingPaymentOperations bookingPaymentOperations, PaymentMapper mapper,
                              String receivingAccountNumber, Clock clock) {
        this(paymentRepository, paymentMethodRepository, bookingPaymentOperations, mapper,
                receivingAccountNumber, "", "unit-test-secret", false, "WEBHOOK_NATIVE", "", clock);
    }

    @Autowired
    public PaymentServiceImpl(PaymentRepository paymentRepository, PaymentMethodRepository paymentMethodRepository,
                              BookingPaymentOperations bookingPaymentOperations, PaymentMapper mapper,
                              @Value("${stayfinder.payment.sepay.bank-account-number:${SEPAY_BANK_ACCOUNT_NUMBER:}}") String receivingAccountNumber,
                              @Value("${stayfinder.payment.sepay.bank-code:${SEPAY_BANK_CODE:}}") String receivingBankCode,
                              @Value("${SEPAY_WEBHOOK_SECRET:}") String webhookSecret,
                              @Value("${stayfinder.payment.reconciliation.enabled:false}") boolean reconciliationEnabled,
                              @Value("${stayfinder.payment.reconciliation.mode:WEBHOOK_NATIVE}") String reconciliationMode,
                              @Value("${stayfinder.payment.sepay.api-token:${SEPAY_API_TOKEN:}}") String sepayApiToken,
                              Clock clock) {
        this.clock = clock;
        this.paymentRepository = paymentRepository;
        this.paymentMethodRepository = paymentMethodRepository;
        this.bookingPaymentOperations = bookingPaymentOperations;
        this.mapper = mapper;
        this.receivingAccountNumber = receivingAccountNumber == null ? "" : receivingAccountNumber.trim();
        this.receivingBankCode = receivingBankCode == null || receivingBankCode.isBlank() ? null : receivingBankCode.trim();
        this.webhookSecret = webhookSecret == null ? "" : webhookSecret.trim();
        this.reconciliationEnabled = reconciliationEnabled;
        this.reconciliationMode = reconciliationMode == null ? "" : reconciliationMode.trim();
        this.sepayApiToken = sepayApiToken == null ? "" : sepayApiToken.trim();
    }

    @Override
    @Transactional
    public PaymentResponse create(UUID bookingId, CreatePaymentRequest request) {
        BookingPaymentView booking = bookingPaymentOperations.findOwnedForUpdate(bookingId, CurrentUser.require().id())
                .orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
        if (booking.status() != BookingStatus.PENDING || booking.expiredAt(clock.instant())) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        }
        if (booking.totalPrice() == null || booking.totalPrice().signum() <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if (receivingAccountNumber.isBlank()) {
            throw new IllegalStateException("SEPAY_BANK_ACCOUNT_NUMBER must be configured before creating payments");
        }
        requireSettlementConfigured();
        if (request != null && request.paymentMethodId() != null
                && !paymentMethodRepository.existsById(request.paymentMethodId())) {
            throw new BusinessException(ErrorCode.PAYMENT_NOT_FOUND);
        }
        Payment existing = paymentRepository.findByBookingIdAndStatus(bookingId, PaymentStatus.PENDING, PageRequest.of(0, 1))
                .stream().findFirst().orElse(null);
        if (existing != null) return toResponse(existing);
        Payment payment = new Payment();
        payment.setBookingId(booking.id());
        payment.setPaymentMethodId(request == null ? null : request.paymentMethodId());
        payment.setAmount(booking.totalPrice());
        payment.setStatus(PaymentStatus.PENDING);
        payment.setCreatedAt(clock.instant());
        return toResponse(paymentRepository.save(payment));
    }

    private static final Map<String, String> SORTS = Map.of("createdAt", "createdAt", "amount", "amount", "status", "status");

    @Override
    @Transactional(readOnly = true)
    public Page<PaymentResponse> list(UUID bookingId, int page, int size, List<String> sort) {
        ownedBooking(bookingId);
        return paymentRepository.findByBookingId(bookingId, Paging.sorted(page, size, sort, SORTS,
                Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")))).map(this::toResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public PaymentResponse pending(UUID bookingId) {
        BookingPaymentView booking = ownedBooking(bookingId);
        if (booking.status() != BookingStatus.PENDING || booking.expiredAt(clock.instant())) {
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE, "Booking hold has expired or is no longer pending");
        }
        if (receivingAccountNumber.isBlank()) {
            throw new BusinessException(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE, "Payment receiving account is not configured");
        }
        requireSettlementConfigured();
        return paymentRepository.findByBookingIdAndStatus(bookingId, PaymentStatus.PENDING, PageRequest.of(0, 1))
                .stream().findFirst().map(this::toResponse)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
    }

    private void requireSettlementConfigured() {
        boolean webhookReady = !webhookSecret.isBlank();
        boolean pollerReady = reconciliationEnabled
                && "VERIFIED_SHARED".equalsIgnoreCase(reconciliationMode)
                && !sepayApiToken.isBlank();
        if (!webhookReady && !pollerReady) {
            throw new BusinessException(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE,
                    "Payment settlement is unavailable; configure SePay webhook secret or active verified reconciliation");
        }
    }

    private PaymentResponse toResponse(Payment payment) {
        PaymentResponse response = mapper.toResponse(payment);
        String acc = receivingAccountNumber.isBlank() ? null : receivingAccountNumber;
        String qrUrl = buildQrImageUrl(acc, receivingBankCode, response.amount(), response.paymentCode());
        return new PaymentResponse(response.id(), response.bookingId(), response.paymentMethodId(),
                response.amount(), response.transactionId(), response.status(), response.createdAt(),
                response.paymentCode(), receivingAccountNumber, receivingBankCode, qrUrl);
    }

    public static String buildQrImageUrl(String accountNumber, String bankCode, java.math.BigDecimal amount, String paymentCode) {
        if (accountNumber == null || accountNumber.isBlank()
                || bankCode == null || bankCode.isBlank()
                || amount == null || amount.signum() <= 0
                || paymentCode == null || paymentCode.isBlank()) {
            return null;
        }
        return "https://qr.sepay.vn/img?acc=" + URLEncoder.encode(accountNumber.trim(), StandardCharsets.UTF_8)
                + "&bank=" + URLEncoder.encode(bankCode.trim(), StandardCharsets.UTF_8)
                + "&amount=" + amount.toBigInteger()
                + "&des=" + URLEncoder.encode(paymentCode.trim(), StandardCharsets.UTF_8);
    }

    private BookingPaymentView ownedBooking(UUID bookingId) {
        return bookingPaymentOperations.findOwned(bookingId, CurrentUser.require().id())
                .orElseThrow(() -> new BusinessException(ErrorCode.BOOKING_NOT_FOUND));
    }
}
