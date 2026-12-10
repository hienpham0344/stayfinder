package io.github.hienpham0344.stayfinder.pricecomparison;

import io.github.hienpham0344.stayfinder.common.exception.GlobalExceptionHandler;
import io.github.hienpham0344.stayfinder.pricecomparison.controller.PriceComparisonController;
import io.github.hienpham0344.stayfinder.pricecomparison.dto.PriceComparisonResponse;
import io.github.hienpham0344.stayfinder.pricecomparison.service.PriceComparisonService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.MethodValidationPostProcessor;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PriceComparisonControllerTest {
    private static final UUID ACCOMMODATION_ID = UUID.randomUUID();
    private static final UUID ROOM_ID = UUID.randomUUID();
    private static final LocalDate CHECK_IN = LocalDate.of(2027, 1, 10);
    private static final LocalDate CHECK_OUT = CHECK_IN.plusDays(3);

    private final PriceComparisonService service = mock(PriceComparisonService.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        MethodValidationPostProcessor validation = new MethodValidationPostProcessor();
        validation.afterPropertiesSet();
        Object controller = validation.postProcessAfterInitialization(new PriceComparisonController(service),
                "priceComparisonController");
        mvc = MockMvcBuilders.standaloneSetup(controller).setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "2"})
    void rejectsInvalidRoomCountWithBadRequest(String rooms) throws Exception {
        mvc.perform(request().param("rooms", rooms))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        verifyNoInteractions(service);
    }

    @Test
    void defaultsToOneRoomAndWrapsTheComparison() throws Exception {
        when(service.compare(ACCOMMODATION_ID, ROOM_ID, CHECK_IN, CHECK_OUT, 1, 2))
                .thenReturn(new PriceComparisonResponse(ACCOMMODATION_ID, ROOM_ID, "Villa Azure", "Deluxe",
                        CHECK_IN, CHECK_OUT, 1, 2, 3, List.of()));

        mvc.perform(request())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("SUCCESS"))
                .andExpect(jsonPath("$.result.rooms").value(1));
    }

    private MockHttpServletRequestBuilder request() {
        return get("/api/accommodations/{accommodationId}/price-comparison", ACCOMMODATION_ID)
                .param("roomId", ROOM_ID.toString()).param("checkIn", CHECK_IN.toString())
                .param("checkOut", CHECK_OUT.toString()).param("guests", "2");
    }
}
