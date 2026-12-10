package io.github.hienpham0344.booking.quote;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class QuoteControllerTest {
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new QuoteController(new QuoteService())).build();

    @ParameterizedTest
    @CsvSource({
            "'\"2027-01-10\"', '\"2027-01-10\"'",
            "'\"2027-01-10\"', '\"2027-01-09\"'",
            "'\"2027-01-10\"', '\"2028-01-11\"'",
            "null, '\"2027-01-13\"'",
            "'\"2027-01-10\"', null"
    })
    void rejectsInvalidDates(String checkIn, String checkOut) throws Exception {
        mvc.perform(quote(checkIn, checkOut)).andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @ValueSource(strings = {"2027-01-13", "2028-01-10"})
    void acceptsAValidQuoteUpTo365Nights(String checkOut) throws Exception {
        mvc.perform(quote("\"2027-01-10\"", "\"" + checkOut + "\""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("BOOKING"))
                .andExpect(jsonPath("$.bookingUrl").value(startsWith("https://www.booking.com/")));
    }

    private MockHttpServletRequestBuilder quote(String checkIn, String checkOut) {
        return post("/api/v1/quotes").contentType(MediaType.APPLICATION_JSON).content("""
                {
                  "accommodationId":"11111111-1111-1111-1111-111111111111",
                  "roomId":"22222222-2222-2222-2222-222222222222",
                  "accommodationName":"Villa Azure","roomName":"Deluxe Ocean View",
                  "referencePricePerNight":1000000,"checkIn":%s,"checkOut":%s,
                  "rooms":1,"guests":2,"currency":"VND"
                }
                """.formatted(checkIn, checkOut));
    }
}
