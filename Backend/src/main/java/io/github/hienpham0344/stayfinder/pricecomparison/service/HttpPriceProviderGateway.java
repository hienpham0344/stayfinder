package io.github.hienpham0344.stayfinder.pricecomparison.service;

import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.Map;

@Component
public class HttpPriceProviderGateway implements PriceProviderGateway {
    private static final Logger log = LoggerFactory.getLogger(HttpPriceProviderGateway.class);
    private final Map<PriceProvider, RestClient> clients;

    public HttpPriceProviderGateway(
            @Value("${price-providers.booking.base-url:http://localhost:8091}") String bookingBaseUrl,
            @Value("${price-providers.agoda.base-url:http://localhost:8092}") String agodaBaseUrl) {
        clients = Map.of(
                PriceProvider.BOOKING, client(bookingBaseUrl),
                PriceProvider.AGODA, client(agodaBaseUrl));
    }

    @Override
    public Result fetch(PriceProvider provider, ProviderQuoteRequest request) {
        RestClient client = clients.get(provider);
        if (client == null) return Result.ERROR;
        try {
            ResponseEntity<ProviderQuoteResponse> response = client.post()
                    .uri("/api/v1/quotes")
                    .body(request)
                    .retrieve()
                    .toEntity(ProviderQuoteResponse.class);
            return response.getStatusCode() == HttpStatus.OK && response.getBody() != null
                    ? Result.success(response.getBody()) : Result.ERROR;
        } catch (RestClientResponseException exception) {
            log.warn("Price provider {} responded with HTTP {}", provider, exception.getStatusCode().value());
            return Result.ERROR;
        } catch (RestClientException exception) {
            log.warn("Price provider {} request failed: {}", provider, exception.getClass().getSimpleName());
            for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
                if (cause instanceof HttpTimeoutException || cause instanceof SocketTimeoutException) {
                    return Result.TIMEOUT;
                }
            }
            return Result.ERROR;
        }
    }

    private RestClient client(String baseUrl) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(2));
        requestFactory.setReadTimeout(Duration.ofSeconds(3));
        return RestClient.builder().baseUrl(baseUrl).requestFactory(requestFactory).build();
    }
}
