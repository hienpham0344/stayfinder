package io.github.hienpham0344.stayfinder.pricecomparison;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceProvider;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteRequest;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.ProviderQuoteResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.service.HttpPriceProviderGateway;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceProviderGateway.Outcome;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceProviderGateway.Result;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HttpPriceProviderGatewayTest {
    private static final UUID ACCOMMODATION_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID ROOM_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final ProviderQuoteRequest REQUEST = new ProviderQuoteRequest(ACCOMMODATION_ID, ROOM_ID,
            "Villa Azure", "Deluxe Ocean View", new BigDecimal("1000000"), LocalDate.of(2027, 1, 10),
            LocalDate.of(2027, 1, 13), 1, 2, "VND");
    private static final String QUOTE = """
            {"provider":"AGODA","providerHotelId":"AGD-H-1","providerRoomId":"AGD-R-1",
            "accommodationId":"11111111-1111-1111-1111-111111111111",
            "roomId":"22222222-2222-2222-2222-222222222222","accommodationName":"Villa Azure",
            "roomName":"Deluxe Ocean View","checkIn":"2027-01-10","checkOut":"2027-01-13",
            "rooms":1,"guests":2,"nights":3,"pricePerNight":940000,"taxesAndFees":357000,
            "totalPrice":3177000,"currency":"VND","available":true,"%s":3,"refundable":false,
            "bookingUrl":"https://www.agoda.com/search?textToSearch=Villa+Azure"}
            """;

    @ParameterizedTest
    @ValueSource(strings = {"availableRooms", "roomsAvailable"})
    void postsProviderContractAndReadsQuote(String availabilityField) throws Exception {
        AtomicReference<String> method = new AtomicReference<>();
        AtomicReference<String> requestBody = new AtomicReference<>();
        Result result = withServer(exchange -> {
            method.set(exchange.getRequestMethod());
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            send(exchange, 200, QUOTE.formatted(availabilityField));
        });

        assertEquals("POST", method.get());
        assertTrue(requestBody.get().contains(ROOM_ID.toString()));
        assertEquals(Outcome.SUCCESS, result.outcome());
        ProviderQuoteResponse quote = result.quote();
        assertEquals(new BigDecimal("3177000"), quote.totalPrice());
        assertEquals(ROOM_ID, quote.roomId());
        assertEquals(3, quote.nights());
        assertEquals(3, quote.availableRooms());
        assertEquals(Boolean.TRUE, quote.available());
    }

    @ParameterizedTest
    @ValueSource(ints = {400, 500})
    void classifiesHttpErrors(int statusCode) throws Exception {
        assertEquals(Result.ERROR, withServer(exchange -> send(exchange, statusCode, "{}")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{broken json", "null", ""})
    void classifiesUnreadableOrEmptyResponses(String body) throws Exception {
        assertEquals(Result.ERROR, withServer(exchange -> send(exchange, 200, body)));
    }

    @Test
    void classifiesConnectionRefusalAsError() throws IOException {
        int port;
        try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            port = socket.getLocalPort();
        }
        assertEquals(Result.ERROR, fetch(port));
    }

    @Test
    void classifiesReadTimeoutAfterHeadersAndPartialBody() throws Exception {
        CountDownLatch releaseResponse = new CountDownLatch(1);
        HttpServer server = startServer(exchange -> {
            try (exchange) {
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, 10);
                exchange.getResponseBody().write('{');
                exchange.getResponseBody().flush();
                releaseResponse.await(10, TimeUnit.SECONDS);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
        });
        try {
            assertEquals(Result.TIMEOUT, fetch(server.getAddress().getPort()));
        } finally {
            releaseResponse.countDown();
            server.stop(0);
        }
    }

    private Result withServer(HttpHandler handler) throws IOException {
        HttpServer server = startServer(handler);
        try {
            return fetch(server.getAddress().getPort());
        } finally {
            server.stop(0);
        }
    }

    private HttpServer startServer(HttpHandler handler) throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/quotes", handler);
        server.start();
        return server;
    }

    private Result fetch(int port) {
        String baseUrl = "http://127.0.0.1:" + port;
        return new HttpPriceProviderGateway(baseUrl, baseUrl).fetch(PriceProvider.AGODA, REQUEST);
    }

    private void send(HttpExchange exchange, int status, String body) throws IOException {
        try (exchange) {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
            if (bytes.length > 0) {
                exchange.getResponseBody().write(bytes);
            }
        }
    }
}
