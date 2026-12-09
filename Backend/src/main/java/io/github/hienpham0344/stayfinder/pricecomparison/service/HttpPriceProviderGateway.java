package io.github.hienpham0344.stayfinder.pricecomparison.service;

import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;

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
    public Optional<ProviderQuoteResponse> fetch(PriceProvider provider, ProviderQuoteRequest request) {
        RestClient client = clients.get(provider);
        if (client == null) return Optional.empty();
        try {
            return Optional.ofNullable(client.post()
                    .uri("/api/v1/quotes")
                    .body(request)
                    .retrieve()
                    .body(ProviderQuoteResponse.class));
        } catch (RestClientException exception) {
            log.warn("Price provider {} is unavailable: {}", provider, exception.getMessage());
            return Optional.empty();
        }
    }

    private RestClient client(String baseUrl) {
        HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(3));
        return RestClient.builder().baseUrl(baseUrl).requestFactory(requestFactory).build();
    }
}
