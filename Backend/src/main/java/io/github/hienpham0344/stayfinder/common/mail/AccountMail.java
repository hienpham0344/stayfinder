package io.github.hienpham0344.stayfinder.common.mail;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

@Component
public class AccountMail {
    private final RestClient client;
    private final String key;
    private final String from;
    private final String web;

    public AccountMail(@Value("${RESEND_API_KEY:}") String key,
                       @Value("${PARTNER_MAIL_FROM:}") String from,
                       @Value("${PARTNER_WEB_URL:}") String web) {
        this.key = key;
        this.from = from;
        this.web = web.replaceAll("/+$", "");
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(4000);
        factory.setReadTimeout(7000);
        this.client = RestClient.builder().requestFactory(factory).build();
    }

    public boolean configured() {
        return !key.isBlank() && !from.isBlank() &&
                (web.startsWith("https://") || web.matches("http://localhost:[0-9]+"));
    }

    public String authUrl() {
        return web + "/auth/demo";
    }

    public void send(String email, String subject, String message) {
        client.post().uri("https://api.resend.com/emails")
                .headers(h -> h.setBearerAuth(key))
                .body(Map.of("from", from, "to", List.of(email), "subject", "StayFinder · " + subject, "text", message))
                .retrieve().toBodilessEntity();
    }
}
