package io.github.hienpham0344.stayfinder.payment;

import io.github.hienpham0344.stayfinder.payment.service.PaymentBackgroundScheduler;
import io.github.hienpham0344.stayfinder.payment.service.SepayTransactionsClient;
import io.github.hienpham0344.stayfinder.payment.service.SepayWebhookProcessor;
import org.junit.jupiter.api.Test;
import org.springframework.boot.convert.ApplicationConversionService;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PaymentPropertyBindingsTest {

    @Test
    void schedulerUsesAlignedReconciliationTransferRetryDelayProperty() throws NoSuchMethodException {
        Scheduled scheduled = PaymentBackgroundScheduler.class.getMethod("retryTransfers")
                .getAnnotation(Scheduled.class);
        assertEquals("${stayfinder.payment.reconciliation.transfer-retry-delay-ms:30000}",
                scheduled.fixedDelayString());

        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("test", Map.of(
                    "stayfinder.payment.reconciliation.transfer-retry-delay-ms", "45000")));
            context.refresh();
            assertEquals("45000", context.getEnvironment().resolvePlaceholders(scheduled.fixedDelayString()));
        }
    }

    @Test
    void sepayBeansSupportSpringPropertyOverridesAndEnvVarFallbacks() {
        try (AnnotationConfigApplicationContext springOverrideCtx = contextWith(Map.of(
                "stayfinder.payment.sepay.api-base-url", "https://override.sepay.example",
                "stayfinder.payment.sepay.api-token", "spring-token",
                "stayfinder.payment.sepay.bank-account-number", "111222333",
                "SEPAY_API_BASE_URL", "https://env.sepay.example",
                "SEPAY_API_TOKEN", "env-token",
                "SEPAY_BANK_ACCOUNT_NUMBER", "999888777"))) {
            SepayTransactionsClient client = springOverrideCtx.getBean(SepayTransactionsClient.class);
            SepayWebhookProcessor processor = springOverrideCtx.getBean(SepayWebhookProcessor.class);
            assertEquals("https://override.sepay.example", ReflectionTestUtils.getField(client, "baseUrl"));
            assertEquals("spring-token", ReflectionTestUtils.getField(client, "token"));
            assertEquals("111222333", ReflectionTestUtils.getField(processor, "receivingAccountNumber"));
        }

        try (AnnotationConfigApplicationContext envFallbackCtx = contextWith(Map.of(
                "SEPAY_API_BASE_URL", "https://env.sepay.example",
                "SEPAY_API_TOKEN", "env-token",
                "SEPAY_BANK_ACCOUNT_NUMBER", "999888777"))) {
            SepayTransactionsClient client = envFallbackCtx.getBean(SepayTransactionsClient.class);
            SepayWebhookProcessor processor = envFallbackCtx.getBean(SepayWebhookProcessor.class);
            assertEquals("https://env.sepay.example", ReflectionTestUtils.getField(client, "baseUrl"));
            assertEquals("env-token", ReflectionTestUtils.getField(client, "token"));
            assertEquals("999888777", ReflectionTestUtils.getField(processor, "receivingAccountNumber"));
        }
    }

    private static AnnotationConfigApplicationContext contextWith(Map<String, Object> properties) {
        AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext();
        context.getBeanFactory().setConversionService(ApplicationConversionService.getSharedInstance());
        context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("test", properties));
        context.registerBean(JsonMapper.class, () -> JsonMapper.builder().build());
        context.register(SepayTransactionsClient.class, SepayWebhookProcessor.class);
        context.refresh();
        return context;
    }
}
