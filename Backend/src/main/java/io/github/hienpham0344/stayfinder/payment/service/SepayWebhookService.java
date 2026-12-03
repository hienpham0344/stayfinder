package io.github.hienpham0344.stayfinder.payment.service;
import io.github.hienpham0344.stayfinder.common.exception.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class SepayWebhookService {
    private final PaymentProvider paymentProvider;
    private final JsonMapper jsonMapper;
    private final SepayWebhookProcessor processor;
    private final PaymentAnomalyRecorder anomalies;
    private final IncomingTransferApplicationCoordinator coordinator;
    public SepayWebhookService(PaymentProvider paymentProvider,JsonMapper jsonMapper,SepayWebhookProcessor processor,
                               PaymentAnomalyRecorder anomalies,IncomingTransferApplicationCoordinator coordinator) {
        this.paymentProvider=paymentProvider;this.jsonMapper=jsonMapper;this.processor=processor;
        this.anomalies=anomalies;this.coordinator=coordinator;
    }
    /** Returns normally once Tx A committed (HTTP 200); intake failure -> PAYMENT_INTAKE_UNAVAILABLE (HTTP 503). */
    @Transactional(propagation=Propagation.NEVER)
    public void handle(byte[] rawBody,String timestamp,String signature) {
        if (!paymentProvider.verifySignedWebhook(rawBody,timestamp,signature)) throw new BusinessException(ErrorCode.UNAUTHORIZED);
        JsonNode event=parseEvent(rawBody);
        IncomingTransferFacts facts;
        try {
            facts=processor.toFacts(event,rawBody);
        } catch (SepayWebhookProcessor.Rejection rejection) {
            anomalies.record(rejection.paymentId(),rejection.bookingId(),rejection.transactionId(),rejection.amount(),rejection.reason());
            throw rejection;
        }
        coordinator.handle(facts);
    }

    private JsonNode parseEvent(byte[] rawBody) {
        final JsonNode event;
        try {
            event = jsonMapper.readTree(rawBody);
        } catch (Exception exception) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if (event == null || !event.isObject()
                || !positiveLong(event.path("id"))
                || !positiveLong(event.path("transferAmount"))
                || (event.hasNonNull("code") && !event.path("code").isTextual())
                || !event.path("accountNumber").isTextual()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        return event;
    }

    private boolean positiveLong(JsonNode value) {
        return value.isIntegralNumber() && value.canConvertToLong() && value.longValue() > 0;
    }
}
