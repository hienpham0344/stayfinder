package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.payment.controller.PaymentController;
import io.github.hienpham0344.stayfinder.payment.service.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SepayWebhookServiceTest {
    private final PaymentProvider provider = mock(PaymentProvider.class);
    private final IncomingTransferApplicationCoordinator coordinator = mock(IncomingTransferApplicationCoordinator.class);
    private final PaymentAnomalyRecorder anomalies = mock(PaymentAnomalyRecorder.class);
    private final JsonMapper mapper = JsonMapper.builder().build();
    private final SepayWebhookService service = new SepayWebhookService(provider, mapper,
            new SepayWebhookProcessor("1234567890", mapper), anomalies, coordinator);

    @Test
    void signedIncomingTransferIsHandedToCoordinatorWithScopedFacts() {
        UUID paymentId = UUID.randomUUID();
        byte[] body = body(paymentId, 500000, "1234567890", "in");
        when(provider.verifySignedWebhook(body, "123", "sha256=valid")).thenReturn(true);

        service.handle(body, "123", "sha256=valid");

        ArgumentCaptor<IncomingTransferFacts> captor = ArgumentCaptor.forClass(IncomingTransferFacts.class);
        verify(coordinator).handle(captor.capture());
        IncomingTransferFacts facts = captor.getValue();
        assertEquals("SEPAY:1234567890:92704", facts.scopedKey());
        assertEquals(new BigDecimal("500000"), facts.amount());
        assertEquals(PaymentCode.fromId(paymentId), facts.paymentCode());
        assertEquals(IncomingTransferFacts.WEBHOOK, facts.source());
        assertTrue(facts.payloadHash().matches("^[0-9a-f]{64}$"));
        assertEquals(facts.payloadHash(), SepayWebhookProcessor.sha256(body));
        verifyNoInteractions(anomalies);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", ",\"code\":null", ",\"code\":\"\"", ",\"code\":\"  \""})
    void signedTransferWithoutPaymentCodeIsAcknowledgedAndHandedToIntake(String codeField) {
        byte[] body = ("{\"id\":92704,\"transferType\":\"in\",\"transferAmount\":500000,"
                + "\"accountNumber\":\"1234567890\"" + codeField + "}").getBytes(StandardCharsets.UTF_8);
        when(provider.verifySignedWebhook(body, "123", "sha256=valid")).thenReturn(true);
        PaymentController controller = new PaymentController(mock(PaymentService.class), service);

        assertEquals(200, controller.webhook(body, "123", "sha256=valid").getStatusCode().value());

        ArgumentCaptor<IncomingTransferFacts> captor = ArgumentCaptor.forClass(IncomingTransferFacts.class);
        verify(coordinator).handle(captor.capture());
        assertNull(captor.getValue().paymentCode());
        verifyNoInteractions(anomalies);
    }

    @Test
    void wrongAccountOrDirectionIsNeverLedgeredOrApplied() {
        byte[] wrongAccount = body(UUID.randomUUID(), 500000, "9999999999", "in");
        byte[] outgoing = body(UUID.randomUUID(), 500000, "1234567890", "out");
        when(provider.verifySignedWebhook(any(), eq("123"), eq("sha256=valid"))).thenReturn(true);

        assertThrows(BusinessException.class, () -> service.handle(wrongAccount, "123", "sha256=valid"));
        assertThrows(BusinessException.class, () -> service.handle(outgoing, "123", "sha256=valid"));
        verifyNoInteractions(coordinator);
        verify(anomalies, times(2)).record(any(), isNull(), eq("92704"), eq(new BigDecimal("500000")), eq("ACCOUNT_OR_DIRECTION_MISMATCH"));
    }

    @Test
    void intakeFailureSurfacesAs503ForProviderRetry() {
        byte[] body = body(UUID.randomUUID(), 500000, "1234567890", "in");
        when(provider.verifySignedWebhook(body, "123", "sha256=valid")).thenReturn(true);
        when(coordinator.handle(any())).thenThrow(new BusinessException(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE));

        BusinessException e = assertThrows(BusinessException.class, () -> service.handle(body, "123", "sha256=valid"));
        assertEquals(ErrorCode.PAYMENT_INTAKE_UNAVAILABLE, e.getErrorCode());
    }

    @Test
    void unsignedOrMalformedRequestsAreRejectedBeforeIntake() {
        byte[] body = "{}".getBytes(StandardCharsets.UTF_8);
        assertEquals(ErrorCode.UNAUTHORIZED,
                assertThrows(BusinessException.class, () -> service.handle(body, "123", "invalid")).getErrorCode());
        when(provider.verifySignedWebhook(body, "123", "sha256=valid")).thenReturn(true);
        assertEquals(ErrorCode.VALIDATION_ERROR,
                assertThrows(BusinessException.class, () -> service.handle(body, "123", "sha256=valid")).getErrorCode());
        verifyNoInteractions(coordinator, anomalies);
    }

    private byte[] body(UUID paymentId, long amount, String account, String type) {
        return ("{\"id\":92704,\"code\":\"" + PaymentCode.fromId(paymentId) + "\",\"transferType\":\"" + type
                + "\",\"transferAmount\":" + amount + ",\"accountNumber\":\"" + account + "\"}").getBytes(StandardCharsets.UTF_8);
    }
}
