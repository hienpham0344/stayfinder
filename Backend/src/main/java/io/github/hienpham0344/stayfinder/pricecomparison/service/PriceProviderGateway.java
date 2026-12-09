package io.github.hienpham0344.stayfinder.pricecomparison.service;

import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;

import java.util.Optional;

public interface PriceProviderGateway {
    Optional<ProviderQuoteResponse> fetch(PriceProvider provider, ProviderQuoteRequest request);
}
