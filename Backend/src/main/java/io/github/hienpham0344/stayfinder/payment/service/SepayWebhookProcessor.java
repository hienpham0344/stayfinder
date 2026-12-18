package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Validates a verified SePay webhook event and normalizes it into ledger facts (no database access). */
@Component
public class SepayWebhookProcessor {
    private static final DateTimeFormatter SEPAY_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final Pattern ISSUED_CODE_PATTERN = Pattern.compile("(?i)(?<![A-Z0-9])(SF[0-9A-V]{26})(?![A-Z0-9])");
    private static final Pattern GENERIC_SF_CODE_PATTERN = Pattern.compile("(?i)(?<![A-Z0-9])(SF(?=[A-Z0-9]*[0-9])[A-Z0-9]{4,38})(?![A-Z0-9])");
    private final String receivingAccountNumber;
    private final JsonMapper jsonMapper;

    public SepayWebhookProcessor(@Value("${stayfinder.payment.sepay.bank-account-number:${SEPAY_BANK_ACCOUNT_NUMBER:}}") String receivingAccountNumber, JsonMapper jsonMapper) {
        this.receivingAccountNumber = receivingAccountNumber; this.jsonMapper = jsonMapper;
    }

    /** @throws Rejection for non-incoming transfers or a different receiving account (kept as a legacy anomaly, never ledgered). */
    public IncomingTransferFacts toFacts(JsonNode event, byte[] rawBody) {
        if (!"in".equals(event.path("transferType").asText())
                || receivingAccountNumber.isBlank()
                || !receivingAccountNumber.equals(event.path("accountNumber").asText())) {
            throw rejection(event, "ACCOUNT_OR_DIRECTION_MISMATCH", ErrorCode.VALIDATION_ERROR);
        }
        String id = Long.toString(event.path("id").longValue());
        BigDecimal amount = BigDecimal.valueOf(event.path("transferAmount").longValue());
        String code = text(event, "code", 255);
        if (code == null) {
            code = extractPaymentCode(text(event, "content", 1000), text(event, "description", 1000));
        } else {
            code = code.trim().toUpperCase(Locale.ROOT);
        }
        String reference = text(event, "referenceCode", 255);
        String brand = text(event, "gateway", 80);
        String sub = text(event, "subAccount", 255);
        Instant occurredAt = parseTime(event.path("transactionDate").asText(null));
        ObjectNode facts = jsonMapper.createObjectNode();
        facts.put("id", id);
        facts.put("amount", amount.toPlainString());
        facts.put("code", code);
        facts.put("accountNumber", receivingAccountNumber);
        if (reference != null) facts.put("referenceCode", reference);
        if (brand != null) facts.put("gateway", brand);
        if (sub != null) facts.put("subAccount", sub);
        if (occurredAt != null) facts.put("occurredAt", occurredAt.toString());
        return new IncomingTransferFacts(IncomingTransferFacts.PROVIDER, receivingAccountNumber, id, id,
                code, reference, brand, receivingAccountNumber, sub, amount,
                occurredAt, IncomingTransferFacts.WEBHOOK, sha256(rawBody), jsonMapper.writeValueAsString(facts));
    }

    public static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    public static String sha256(String value) { return sha256(value.getBytes(StandardCharsets.UTF_8)); }

    public static String extractPaymentCode(String... texts) {
        String issued = findSingleCode(ISSUED_CODE_PATTERN, texts);
        if (issued != null) return issued;
        return findSingleCode(GENERIC_SF_CODE_PATTERN, texts);
    }

    private static String findSingleCode(Pattern pattern, String... texts) {
        Set<String> matches = new LinkedHashSet<>();
        for (String text : texts) {
            if (text == null || text.isBlank()) continue;
            Matcher matcher = pattern.matcher(text);
            while (matcher.find()) {
                matches.add(matcher.group(1).toUpperCase(Locale.ROOT));
                if (matches.size() > 1) return null;
            }
        }
        return matches.size() == 1 ? matches.iterator().next() : null;
    }

    private static String text(JsonNode event, String field, int max) {
        JsonNode node = event.path(field);
        if (!node.isTextual() || node.asText().isBlank()) return null;
        String value = node.asText();
        return value.length() > max ? value.substring(0, max) : value;
    }

    private static Instant parseTime(String value) {
        if (value == null) return null;
        try { return LocalDateTime.parse(value, SEPAY_TIME).toInstant(ZoneOffset.ofHours(7)); }
        catch (RuntimeException exception) { return null; }
    }

    private Rejection rejection(JsonNode event, String reason, ErrorCode code) {
        UUID paymentId = null;
        try { paymentId = PaymentCode.toId(event.path("code").asText()); } catch (IllegalArgumentException ignored) { /* unknown */ }
        return new Rejection(code, paymentId, null, Long.toString(event.path("id").longValue()),
                BigDecimal.valueOf(event.path("transferAmount").longValue()), reason);
    }

    public static class Rejection extends BusinessException {
        private final UUID paymentId;
        private final UUID bookingId;
        private final String transactionId;
        private final BigDecimal amount;
        private final String reason;
        public Rejection(ErrorCode code, UUID paymentId, UUID bookingId, String transactionId, BigDecimal amount, String reason) {
            super(code); this.paymentId = paymentId; this.bookingId = bookingId; this.transactionId = transactionId;
            this.amount = amount; this.reason = reason;
        }
        public UUID paymentId() { return paymentId; }
        public UUID bookingId() { return bookingId; }
        public String transactionId() { return transactionId; }
        public BigDecimal amount() { return amount; }
        public String reason() { return reason; }
    }
}
