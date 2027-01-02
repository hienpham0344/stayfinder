package io.github.hienpham0344.stayfinder.partner.calendar;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.github.hienpham0344.stayfinder.common.response.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/partner/rooms/{roomId}/calendar")
@RequiredArgsConstructor
public class CalendarController {
    private final CalendarService calendar;

    public enum State { OPEN, BLOCKED, EXTERNAL, RESERVED }
    public record Day(LocalDate date, State state, BigDecimal basePrice, BigDecimal price, BigDecimal customPrice) {}
    public record Update(LocalDate from, LocalDate until, State state) {}
    public record PriceUpdate(LocalDate from, LocalDate until,
                              @JsonProperty(required = true) @JsonDeserialize(using = PriceReader.class) BigDecimal price,
                              @JsonDeserialize(using = WeekendReader.class) Boolean weekendsOnly) {}

    // Avoid scalar coercion: only JSON null resets rates, and false targets every night.
    static final class PriceReader extends ValueDeserializer<BigDecimal> {
        @Override
        public BigDecimal deserialize(JsonParser parser, DeserializationContext context) {
            return parser.getDecimalValue();
        }
    }

    static final class WeekendReader extends ValueDeserializer<Boolean> {
        @Override
        public Boolean deserialize(JsonParser parser, DeserializationContext context) {
            return parser.getBooleanValue();
        }
    }

    @GetMapping
    public ApiResponse<List<Day>> list(@PathVariable UUID roomId, @RequestParam LocalDate from,
                                       @RequestParam LocalDate until) {
        return ApiResponse.success(calendar.read(roomId,from,until));
    }

    @PutMapping
    public ApiResponse<List<Day>> update(@PathVariable UUID roomId, @RequestBody Update request) {
        return ApiResponse.success(calendar.update(roomId,request));
    }

    @PutMapping("/prices")
    public ApiResponse<List<Day>> updatePrices(@PathVariable UUID roomId, @RequestBody PriceUpdate request) {
        return ApiResponse.success(calendar.updatePrices(roomId,request));
    }
}
