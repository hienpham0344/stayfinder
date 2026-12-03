package io.github.hienpham0344.stayfinder.payment.service;

import java.math.BigDecimal;
import java.time.Instant;

/** Normalized provider money-in facts, independent of webhook vs poll source. */
public record IncomingTransferFacts(String provider, String providerScope, String providerTxId, String sourceTxId,
                                    String paymentCode, String referenceCode, String bankBrand, String accountNumber,
                                    String subAccount, BigDecimal amount, Instant occurredAt, String source,
                                    String payloadHash, String factsJson) {
    public static final String PROVIDER = "SEPAY";
    public static final String WEBHOOK = "WEBHOOK";
    public static final String POLL = "RECONCILIATION_POLL";

    /** Value written to payments.transaction_id: SEPAY:&lt;provider_scope&gt;:&lt;id&gt;. */
    public String scopedKey() { return scopedKey(providerScope, providerTxId); }

    public static String scopedKey(String scope, String txId) { return PROVIDER + ":" + scope + ":" + txId; }
}
