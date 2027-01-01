package io.github.hienpham0344.stayfinder.payment.controller;

import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import io.github.hienpham0344.stayfinder.payment.service.PaymentReceiptService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
public class PaymentReceiptController {
    private final PaymentReceiptService receipts;

    public PaymentReceiptController(PaymentReceiptService receipts) {
        this.receipts = receipts;
    }

    @GetMapping("/api/bookings/{bookingId}/receipt")
    public ResponseEntity<ApiResponse<String>> receipt(@PathVariable UUID bookingId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(receipts.generate(bookingId)));
    }
}
