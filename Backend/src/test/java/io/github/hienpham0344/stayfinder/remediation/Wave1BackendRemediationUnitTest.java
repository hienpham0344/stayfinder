package io.github.hienpham0344.stayfinder.remediation;

import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationResponse;
import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationSearch;
import io.github.hienpham0344.stayfinder.accommodation.service.CatalogSearchService;
import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentOperations;
import io.github.hienpham0344.stayfinder.booking.service.BookingPaymentView;
import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.common.enums.BookingStatus;
import io.github.hienpham0344.stayfinder.common.enums.PaymentStatus;
import io.github.hienpham0344.stayfinder.common.enums.RoomStatus;
import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.common.exception.IntegrityViolationClassifier;
import io.github.hienpham0344.stayfinder.management.service.ManagementValidation;
import io.github.hienpham0344.stayfinder.payment.entity.Payment;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentIncomingTransfer;
import io.github.hienpham0344.stayfinder.payment.entity.PaymentTransferReconciliation;
import io.github.hienpham0344.stayfinder.payment.mapper.PaymentMapper;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentIncomingTransferRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentMethodRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentRepository;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentTransferReconciliationRepository;
import io.github.hienpham0344.stayfinder.payment.service.IncomingTransferApplicationService;
import io.github.hienpham0344.stayfinder.payment.service.PaymentCaseWriter;
import io.github.hienpham0344.stayfinder.payment.service.PaymentCode;
import io.github.hienpham0344.stayfinder.payment.service.PaymentServiceImpl;
import io.github.hienpham0344.stayfinder.payment.service.SepayWebhookProcessor;
import io.github.hienpham0344.stayfinder.payment.service.TransferCaseException;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.service.HttpPriceProviderGateway;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceComparisonService;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceProviderGateway;
import io.github.hienpham0344.stayfinder.recommendation.repository.RecommendationRepository;
import io.github.hienpham0344.stayfinder.recommendation.service.RecommendationService;
import io.github.hienpham0344.stayfinder.room.dto.RoomResponse;
import io.github.hienpham0344.stayfinder.room.service.RoomService;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.postgresql.util.PSQLException;
import org.postgresql.util.PSQLState;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.data.domain.PageImpl;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class Wave1BackendRemediationUnitTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
        ManagementValidation.setAllowLoopbackHttpImages(false);
    }

    @Test
    void integrityClassifierHandlesNullConstraintNameWithoutNpe() {
        for (String state : List.of("23505", "23503", "23514", "23P01")) {
            var serverMsg = new org.postgresql.util.ServerErrorMessage("SERROR\0C" + state + "\0Mtrigger failure without constraint name");
            PSQLException psql = new PSQLException(serverMsg);
            assertNull(psql.getServerErrorMessage().getConstraint());
            assertDoesNotThrow(() -> assertTrue(IntegrityViolationClassifier.classify(psql).isEmpty()));
        }
    }

    @Test
    void priceComparisonValidatesProviderMathComputesTrueNumericalBestValueAndHonestRefundability() {
        Instant now = Instant.parse("2027-05-10T02:00:00Z"); // 2027-05-10 09:00 Asia/Ho_Chi_Minh
        BookingPolicy policy = new BookingPolicy(Clock.fixed(now, ZoneOffset.UTC), 15, "Asia/Ho_Chi_Minh", "12:00");
        UUID accId = UUID.randomUUID();
        UUID roomId = UUID.randomUUID();
        RoomService roomService = mock(RoomService.class);
        RoomResponse room = new RoomResponse(roomId, accId, UUID.randomUUID(), "Ocean Suite",
                new BigDecimal("1000000"), "Suite", RoomStatus.AVAILABLE, 2);
        when(roomService.getAvailableRoom(eq(accId), eq(roomId), any(), any(), eq(2)))
                .thenReturn(new RoomService.AvailableRoom(room, "StayFinder Resort"));

        PriceProviderGateway gateway = new PriceProviderGateway() {
            @Override
            public String dataMode() {
                return "LIVE";
            }

            @Override
            public Result fetch(PriceProvider provider, ProviderQuoteRequest req) {
                int nights = (int) java.time.temporal.ChronoUnit.DAYS.between(req.checkIn(), req.checkOut());
                if (provider == PriceProvider.BOOKING) {
                    // Cheaper than StayFinder (900k * nights + 50k < 1000k * nights for nights=2: 1.85M < 2.0M)
                    BigDecimal nightly = new BigDecimal("900000");
                    BigDecimal fees = new BigDecimal("50000");
                    return Result.success(new ProviderQuoteResponse("BOOKING", "B1", "R1", accId, roomId,
                            req.accommodationName(), req.roomName(), req.checkIn(), req.checkOut(), 1, 2, nights,
                            nightly, fees, nightly.multiply(BigDecimal.valueOf(nights)).add(fees),
                            "VND", true, 3, true, "https://www.booking.com/hotel/vn/test"));
                }
                // Agoda returns broken math: 900k * nights + 50k != 123456
                return Result.success(new ProviderQuoteResponse("AGODA", "A1", "R2", accId, roomId,
                        req.accommodationName(), req.roomName(), req.checkIn(), req.checkOut(), 1, 2, nights,
                        new BigDecimal("900000"), new BigDecimal("50000"), new BigDecimal("123456"),
                        "VND", true, 2, true, "https://www.agoda.com/test"));
            }
        };

        PriceComparisonService service = new PriceComparisonService(roomService, gateway, policy);
        // Same-day check-in (2027-05-10): StayFinder refundable must be FALSE (today == checkIn)
        var sameDay = service.compare(accId, roomId, LocalDate.of(2027, 5, 10), LocalDate.of(2027, 5, 12), 1, 2);
        assertEquals("LIVE", sameDay.dataMode());
        PriceQuoteResponse sfSameDay = sameDay.quotes().get(0);
        PriceQuoteResponse bookingQuote = sameDay.quotes().get(1);
        PriceQuoteResponse agodaQuote = sameDay.quotes().get(2);
        assertFalse(sfSameDay.refundable(), "Same-day check-in cannot be cancelled once CONFIRMED");
        assertFalse(sfSameDay.bestValue(), "Pricier StayFinder offer must NOT be badged bestValue");
        assertTrue(bookingQuote.bestValue(), "Cheaper OTA offer must win bestValue");
        assertEquals("PROVIDER_ERROR", agodaQuote.status(), "Invalid provider quote math must map to PROVIDER_ERROR");

        // Future check-in (2027-05-12): StayFinder refundable must be TRUE (today < checkIn)
        var futureStay = service.compare(accId, roomId, LocalDate.of(2027, 5, 12), LocalDate.of(2027, 5, 14), 1, 2);
        assertTrue(futureStay.quotes().get(0).refundable());

        assertTrue(HttpPriceProviderGateway.isSandboxUrl("http://localhost:8091"));
        assertTrue(HttpPriceProviderGateway.isSandboxUrl("http://127.0.0.1:8092"));
        assertTrue(HttpPriceProviderGateway.isSandboxUrl("http://agoda.stayfinder.local:8092"));
        assertFalse(HttpPriceProviderGateway.isSandboxUrl("https://supply.agoda.com"));
    }

    @Test
    void paymentServiceEnforcesSettlementReadinessHoldExpiryAndBuildsQrImageUrl() {
        Instant now = Instant.parse("2027-06-01T10:00:00Z");
        Clock clock = Clock.fixed(now, ZoneOffset.UTC);
        UUID userId = UUID.randomUUID();
        UUID bookingId = UUID.randomUUID();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new CurrentUser(userId, "c@stayfinder.local", UserRole.CUSTOMER), null, List.of()));

        PaymentRepository payments = mock(PaymentRepository.class);
        PaymentMethodRepository methods = mock(PaymentMethodRepository.class);
        BookingPaymentOperations bookings = mock(BookingPaymentOperations.class);

        // Dead settlement (no webhook secret and reconciliation disabled) -> 503 PAYMENT_INTAKE_UNAVAILABLE
        PaymentServiceImpl deadSettlement = new PaymentServiceImpl(payments, methods, bookings,
                Mappers.getMapper(PaymentMapper.class), "0123456789", "MBBank", "", false, "WEBHOOK_NATIVE", "", clock);
        when(bookings.findOwnedForUpdate(bookingId, userId)).thenReturn(Optional.of(
                new BookingPaymentView(bookingId, userId, new BigDecimal("1500000"), BookingStatus.PENDING, now.plusSeconds(600))));
        assertEquals(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE,
                assertThrows(BusinessException.class, () -> deadSettlement.create(bookingId, null)).getErrorCode());

        // Active webhook + bank code -> returns receivingBankCode & qrImageUrl, and rejects expired pending()
        PaymentServiceImpl active = new PaymentServiceImpl(payments, methods, bookings,
                Mappers.getMapper(PaymentMapper.class), "0123456789", "MBBank", "secret-1", false, "WEBHOOK_NATIVE", "", clock);
        when(payments.findByBookingIdAndStatus(eq(bookingId), eq(PaymentStatus.PENDING), any())).thenReturn(List.of());
        when(payments.save(any(Payment.class))).thenAnswer(inv -> {
            Payment p = inv.getArgument(0);
            p.setId(UUID.fromString("11111111-2222-3333-4444-555555555555"));
            return p;
        });
        var created = active.create(bookingId, null);
        assertEquals("MBBank", created.receivingBankCode());
        assertNotNull(created.qrImageUrl());
        assertTrue(created.qrImageUrl().startsWith("https://qr.sepay.vn/img?acc=0123456789&bank=MBBank&amount=1500000&des=SF"));

        // Expired booking hold on pending() -> 409 BOOKING_INVALID_STATE
        when(bookings.findOwned(bookingId, userId)).thenReturn(Optional.of(
                new BookingPaymentView(bookingId, userId, new BigDecimal("1500000"), BookingStatus.PENDING, now.minusSeconds(1))));
        assertEquals(ErrorCode.BOOKING_INVALID_STATE,
                assertThrows(BusinessException.class, () -> active.pending(bookingId)).getErrorCode());
    }

    @Test
    void sepayWebhookProcessorExtractsPaymentCodeFromContentWhenCodeFieldIsBlank() throws Exception {
        JsonMapper mapper = JsonMapper.builder().build();
        SepayWebhookProcessor processor = new SepayWebhookProcessor("00009999", mapper);
        String issuedCode = PaymentCode.fromId(UUID.randomUUID());
        String raw = "{\"id\":771,\"code\":\"   \",\"content\":\"IBFT chuyen khoan " + issuedCode.toLowerCase() + " thanh toan\","
                + "\"transferAmount\":500000,\"accountNumber\":\"00009999\",\"transferType\":\"in\"}";
        var facts = processor.toFacts(mapper.readTree(raw), raw.getBytes(StandardCharsets.UTF_8));
        assertEquals(issuedCode, facts.paymentCode());

        // Ambiguous multiple distinct SF codes must return null so transfer stays safely UNMATCHED
        String secondCode = PaymentCode.fromId(UUID.randomUUID());
        assertNull(SepayWebhookProcessor.extractPaymentCode("Memo " + issuedCode + " or " + secondCode));
    }

    @Test
    void transientDbLockFailureBubblesForRetryInsteadOfPermanentTransferCaseException() {
        Instant now = Instant.parse("2027-06-01T00:00:00Z");
        Clock clock = Clock.fixed(now, ZoneOffset.UTC);
        PaymentTransferReconciliationRepository projections = mock(PaymentTransferReconciliationRepository.class);
        PaymentIncomingTransferRepository transfers = mock(PaymentIncomingTransferRepository.class);
        PaymentRepository payments = mock(PaymentRepository.class);
        BookingPaymentOperations bookings = mock(BookingPaymentOperations.class);
        PaymentCaseWriter caseWriter = mock(PaymentCaseWriter.class);
        IncomingTransferApplicationService service = new IncomingTransferApplicationService(
                projections, transfers, payments, bookings, caseWriter, clock);

        UUID transferId = UUID.randomUUID();
        UUID paymentId = UUID.randomUUID();
        UUID bookingId = UUID.randomUUID();
        PaymentTransferReconciliation rec = new PaymentTransferReconciliation();
        rec.setTransferId(transferId);
        rec.setDisposition(PaymentTransferReconciliation.RECORDED);
        PaymentIncomingTransfer transfer = new PaymentIncomingTransfer();
        transfer.setId(transferId);
        transfer.setProvider("SEPAY");
        transfer.setProviderScope("00000000");
        transfer.setProviderTxId("999");
        transfer.setPaymentCode(PaymentCode.fromId(paymentId));
        transfer.setAmount(new BigDecimal("200000"));
        Payment payment = new Payment();
        payment.setId(paymentId);
        payment.setBookingId(bookingId);
        payment.setAmount(new BigDecimal("200000"));
        payment.setStatus(PaymentStatus.PENDING);

        when(projections.findForUpdate(transferId)).thenReturn(Optional.of(rec));
        when(transfers.findById(transferId)).thenReturn(Optional.of(transfer));
        when(payments.findByTransactionId(any())).thenReturn(Optional.empty());
        when(payments.findBookingIdById(paymentId)).thenReturn(Optional.of(bookingId));
        when(bookings.findForUpdate(bookingId)).thenReturn(Optional.of(
                new BookingPaymentView(bookingId, UUID.randomUUID(), new BigDecimal("200000"), BookingStatus.PENDING, now.plusSeconds(300))));
        when(payments.findForUpdate(paymentId)).thenReturn(Optional.of(payment));

        // 1) Transient lock timeout MUST bubble as CannotAcquireLockException (NOT TransferCaseException!)
        doThrow(new CannotAcquireLockException("deadlock/lock timeout")).when(bookings).confirm(bookingId);
        assertThrows(CannotAcquireLockException.class, () -> service.apply(transferId));

        // 2) Domain rejection (e.g. partner banned / room closed) MUST map to TransferCaseException
        reset(bookings);
        when(bookings.findForUpdate(bookingId)).thenReturn(Optional.of(
                new BookingPaymentView(bookingId, UUID.randomUUID(), new BigDecimal("200000"), BookingStatus.PENDING, now.plusSeconds(300))));
        payment.setStatus(PaymentStatus.PENDING);
        doThrow(new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE)).when(bookings).confirm(bookingId);
        assertThrows(TransferCaseException.class, () -> service.apply(transferId));
    }

    @Test
    void managementValidationSupportsConfigurableLoopbackHttpImagesOnlyWhenEnabled() {
        ManagementValidation.setAllowLoopbackHttpImages(false);
        assertThrows(BusinessException.class,
                () -> ManagementValidation.imageUrls(List.of("http://127.0.0.1:49518/assets/hotel.jpg")));

        ManagementValidation.setAllowLoopbackHttpImages(true);
        assertDoesNotThrow(() -> ManagementValidation.imageUrls(List.of(
                "http://127.0.0.1:49518/assets/hotel.jpg",
                "http://localhost:8081/demo.png",
                "https://cdn.stayfinder.vn/photo.jpg")));
        assertThrows(BusinessException.class,
                () -> ManagementValidation.imageUrls(List.of("http://evil.example.com/photo.jpg")));
    }

    @Test
    void recommendationExcludesBookedAndFavoritedPropertiesAndComputesTrueEvenMedian() {
        assertEquals(new BigDecimal("150000"), RecommendationService.computeMedian(
                List.of(new BigDecimal("100000"), new BigDecimal("200000"))));
        assertEquals(new BigDecimal("200000"), RecommendationService.computeMedian(
                List.of(new BigDecimal("100000"), new BigDecimal("200000"), new BigDecimal("900000"))));

        UUID userId = UUID.randomUUID();
        UUID stayedId = UUID.randomUUID();
        UUID favoritedId = UUID.randomUUID();
        UUID freshMatchId = UUID.randomUUID();
        UUID typeId = UUID.randomUUID();
        UUID featureId = UUID.randomUUID();

        CatalogSearchService search = mock(CatalogSearchService.class);
        RecommendationRepository repo = mock(RecommendationRepository.class);
        AccommodationResponse stayed = new AccommodationResponse(stayedId, "Already Stayed", "HN", null, null, "",
                new BigDecimal("200000"), AccommodationStatus.ACTIVE, typeId, UUID.randomUUID(), new BigDecimal("200000"), null);
        AccommodationResponse favorited = new AccommodationResponse(favoritedId, "Already Favorited", "HN", null, null, "",
                new BigDecimal("200000"), AccommodationStatus.ACTIVE, typeId, UUID.randomUUID(), new BigDecimal("200000"), null);
        AccommodationResponse fresh = new AccommodationResponse(freshMatchId, "Brand New Gem", "HN", null, null, "",
                new BigDecimal("200000"), AccommodationStatus.ACTIVE, typeId, UUID.randomUUID(), new BigDecimal("200000"), null);

        when(search.search(any(), any())).thenReturn(new PageImpl<>(List.of(stayed, favorited, fresh)));
        when(repo.preferences(userId)).thenReturn(List.of(
                new RecommendationRepository.Preference(stayedId, typeId, new BigDecimal("200000"))));
        when(repo.excludedAccommodationIds(userId)).thenReturn(Set.of(stayedId, favoritedId));
        when(repo.features(any())).thenReturn(Map.of(stayedId, Set.of(featureId), freshMatchId, Set.of(featureId)));
        when(repo.ratings(any())).thenReturn(Map.of(freshMatchId, new RecommendationRepository.Rating(4.9, 12)));

        RecommendationService service = new RecommendationService(search, repo);
        List<AccommodationResponse> results = service.recommend(userId,
                new AccommodationSearch(null, null, null, null, null, null, null, 2), 5);
        assertEquals(1, results.size());
        assertEquals(freshMatchId, results.get(0).id());
    }
}
