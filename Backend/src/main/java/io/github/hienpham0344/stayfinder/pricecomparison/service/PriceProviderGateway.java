package io.github.hienpham0344.stayfinder.pricecomparison.service;

import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;

public interface PriceProviderGateway {
    Result fetch(PriceProvider provider, ProviderQuoteRequest request);

    default String dataMode() {
        return "SANDBOX";
    }

    enum Outcome { SUCCESS, TIMEOUT, ERROR }

    record Result(Outcome outcome, ProviderQuoteResponse quote) {
        public static final Result ERROR = new Result(Outcome.ERROR, null);
        public static final Result TIMEOUT = new Result(Outcome.TIMEOUT, null);

        public static Result success(ProviderQuoteResponse quote) {
            return new Result(Outcome.SUCCESS, quote);
        }
    }
}
