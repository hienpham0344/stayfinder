package io.github.hienpham0344.stayfinder.payment.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/** Read-only SePay transactions list client (java.net.http, no extra dependencies). Incoming transfers only. */
@Component
public class SepayTransactionsClient {
    static final int LIMIT = 5000;
    static final String WINDOW_TOO_LARGE = "SEPAY_WINDOW_TOO_LARGE";
    private static final ZoneOffset VN = ZoneOffset.ofHours(7);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final HttpClient http;
    private final JsonMapper jsonMapper;
    private final String baseUrl;
    private final String token;
    private final Duration timeout;

    @Autowired
    public SepayTransactionsClient(JsonMapper jsonMapper,
                                   @Value("${stayfinder.payment.sepay.api-base-url:${SEPAY_API_BASE_URL:https://my.sepay.vn}}") String baseUrl,
                                   @Value("${stayfinder.payment.sepay.api-token:${SEPAY_API_TOKEN:}}") String token,
                                   @Value("${stayfinder.payment.reconciliation.timeout:PT10S}") Duration timeout) {
        this(HttpClient.newBuilder().connectTimeout(timeout).build(), jsonMapper, baseUrl, token, timeout);
    }

    public SepayTransactionsClient(HttpClient http, JsonMapper jsonMapper, String baseUrl, String token, Duration timeout) {
        this.http = http; this.jsonMapper = jsonMapper; this.baseUrl = baseUrl; this.token = token; this.timeout = timeout;
    }

    /** Incoming transfers for the account in [from, to]. A full page signals that the caller must split the window. */
    public List<IncomingTransferFacts> fetch(String accountNumber, Instant from, Instant to) {
        if (token == null || token.isBlank()) throw new SepayClientException("SEPAY_API_TOKEN_MISSING", null, null);
        String query = "account_number=" + enc(accountNumber)
                + "&transaction_date_min=" + enc(TIME.format(from.atOffset(VN)))
                + "&transaction_date_max=" + enc(TIME.format(to.atOffset(VN))) + "&limit=" + LIMIT;
        HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/userapi/transactions/list?" + query))
                .timeout(timeout).header("Authorization", "Bearer " + token).header("Accept", "application/json").GET().build();
        HttpResponse<String> response;
        try {
            response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new SepayClientException("SEPAY_INTERRUPTED", null, exception);
        } catch (IOException exception) {
            throw new SepayClientException("SEPAY_UNREACHABLE", null, exception);
        }
        if (response.statusCode() == 429) {
            throw new SepayClientException("SEPAY_RATE_LIMITED", retryAfter(response), null);
        }
        if (response.statusCode() != 200) throw new SepayClientException("SEPAY_HTTP_" + response.statusCode(), null, null);
        JsonNode transactions;
        try {
            transactions = jsonMapper.readTree(response.body()).path("transactions");
        } catch (RuntimeException exception) {
            throw new SepayClientException("SEPAY_BAD_RESPONSE", null, exception);
        }
        if (!transactions.isArray()) throw new SepayClientException("SEPAY_BAD_RESPONSE", null, null);
        if (transactions.size() >= LIMIT) throw new SepayClientException(WINDOW_TOO_LARGE, null, null);
        List<IncomingTransferFacts> result = new ArrayList<>();
        for (JsonNode tx : transactions) {
            IncomingTransferFacts facts = toFacts(accountNumber, tx);
            if (facts != null) result.add(facts);
        }
        return result;
    }

    IncomingTransferFacts toFacts(String scope, JsonNode tx) {
        String id = tx.path("id").asText("");
        BigDecimal in = amount(tx.path("amount_in"));
        if (id.isBlank() || id.length() > 128 || in == null || in.signum() <= 0) return null; // outgoing / malformed / fractional
        String code = text(tx, "code", 255);
        String reference = text(tx, "reference_number", 255);
        String brand = text(tx, "bank_brand_name", 80);
        String sub = text(tx, "sub_account", 255);
        Instant at = null;
        try { at = LocalDateTime.parse(tx.path("transaction_date").asText(""), TIME).toInstant(VN); }
        catch (RuntimeException ignored) { /* optional */ }
        ObjectNode facts = jsonMapper.createObjectNode();
        facts.put("id", id); facts.put("amount", in.toPlainString()); facts.put("accountNumber", scope);
        if (code != null) facts.put("code", code);
        if (reference != null) facts.put("referenceCode", reference);
        if (brand != null) facts.put("gateway", brand);
        if (sub != null) facts.put("subAccount", sub);
        if (at != null) facts.put("occurredAt", at.toString());
        String json = jsonMapper.writeValueAsString(facts);
        return new IncomingTransferFacts(IncomingTransferFacts.PROVIDER, scope, id, id, code, reference, brand, scope, sub,
                in, at, IncomingTransferFacts.POLL, SepayWebhookProcessor.sha256(json), json);
    }

    private static BigDecimal amount(JsonNode node) {
        try {
            BigDecimal value = new BigDecimal(node.asText("0")).stripTrailingZeros();
            return value.scale() > 0 ? null : value.setScale(0);
        } catch (NumberFormatException exception) {
            return null;
        }
    }

    private static String text(JsonNode tx, String field, int max) {
        JsonNode node = tx.path(field);
        if (!node.isTextual() || node.asText().isBlank()) return null;
        return node.asText().length() > max ? node.asText().substring(0, max) : node.asText();
    }

    private static Duration retryAfter(HttpResponse<String> response) {
        try {
            return response.headers().firstValue("Retry-After").map(v -> Duration.ofSeconds(Math.max(1, Long.parseLong(v.trim())))).orElse(null);
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private static String enc(String v) { return URLEncoder.encode(v, StandardCharsets.UTF_8); }
}
