package io.github.hienpham0344.stayfinder.pricecomparison;

import com.sun.net.httpserver.HttpServer;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.service.HttpPriceProviderGateway;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HttpPriceProviderGatewayTest {
    @Test
    void postsProviderContractAndReadsQuote() throws Exception {
        UUID accommodationId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID roomId = UUID.fromString("22222222-2222-2222-2222-222222222222");
        String json = """
                {"provider":"AGODA","providerHotelId":"AGD-H-1","providerRoomId":"AGD-R-1",
                "accommodationId":"11111111-1111-1111-1111-111111111111",
                "roomId":"22222222-2222-2222-2222-222222222222","accommodationName":"Villa Azure",
                "roomName":"Deluxe Ocean View","checkIn":"2027-01-10","checkOut":"2027-01-13",
                "rooms":1,"guests":2,"nights":3,"pricePerNight":940000,"taxesAndFees":357000,
                "totalPrice":3177000,"currency":"VND","availableRooms":3,"refundable":false,
                "bookingUrl":"https://mock.agoda.local/quote"}
                """;
        HttpServer server = HttpServer.create(new InetSocketAddress(0), 0);
        server.createContext("/api/v1/quotes", exchange -> {
            assertEquals("POST", exchange.getRequestMethod());
            String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            assertTrue(requestBody.contains(roomId.toString()));
            byte[] body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            String baseUrl = "http://localhost:" + server.getAddress().getPort();
            HttpPriceProviderGateway gateway = new HttpPriceProviderGateway(baseUrl, baseUrl);
            ProviderQuoteRequest request = new ProviderQuoteRequest(accommodationId, roomId, "Villa Azure",
                    "Deluxe Ocean View", new BigDecimal("1000000"), LocalDate.of(2027, 1, 10),
                    LocalDate.of(2027, 1, 13), 1, 2, "VND");

            Optional<ProviderQuoteResponse> result = gateway.fetch(PriceProvider.AGODA, request);

            assertTrue(result.isPresent());
            assertEquals(new BigDecimal("3177000"), result.get().totalPrice());
            assertEquals(roomId, result.get().roomId());
        } finally {
            server.stop(0);
        }
    }
}
