package io.github.hienpham0344.stayfinder.payment.service;

import io.github.hienpham0344.stayfinder.payment.dto.CreatePaymentRequest;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentResponse;

import org.springframework.data.domain.Page;

import java.util.UUID;

public interface PaymentService {
    PaymentResponse create(UUID bookingId, CreatePaymentRequest request);
    Page<PaymentResponse> list(UUID bookingId, int page, int size, java.util.List<String> sort);
    PaymentResponse pending(UUID bookingId);
}
