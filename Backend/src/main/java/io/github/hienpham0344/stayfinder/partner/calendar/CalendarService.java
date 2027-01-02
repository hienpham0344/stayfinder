package io.github.hienpham0344.stayfinder.partner.calendar;

import io.github.hienpham0344.stayfinder.booking.service.BookingPolicy;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import static io.github.hienpham0344.stayfinder.common.exception.ErrorCode.*;
import static io.github.hienpham0344.stayfinder.partner.calendar.CalendarController.*;

@Service
@RequiredArgsConstructor
public class CalendarService {
    private final CalendarRepository rooms;
    private final BookingPolicy policy;

    private UUID authorize(UUID room, LocalDate from, LocalDate until, boolean lock) {
        if (from == null || until == null || from.isBefore(policy.today()) || !until.isAfter(from)
                || ChronoUnit.DAYS.between(from,until)>62 || until.getYear()>9999)
            throw new BusinessException(VALIDATION_ERROR);
        UUID partner=CurrentUser.require().id();
        if (!rooms.owned(room,partner,lock)) throw new BusinessException(RESOURCE_NOT_FOUND);
        return partner;
    }

    @Transactional(readOnly=true)
    public List<Day> read(UUID room, LocalDate from, LocalDate until) {
        authorize(room,from,until,false);
        return rooms.days(room,from,until,policy.now());
    }

    @Transactional
    public List<Day> update(UUID room, Update request) {
        var state=request.state();
        if (state==null || state==State.RESERVED) throw new BusinessException(VALIDATION_ERROR);
        var partner=authorize(room,request.from(),request.until(),true);
        var days=rooms.days(room,request.from(),request.until(),policy.now());
        if (days.stream().anyMatch(d -> d.state()==State.RESERVED))
            throw new BusinessException(ROOM_NOT_AVAILABLE);
        rooms.replace(room,partner,request);
        return days.stream().map(d -> new Day(d.date(),state,d.basePrice(),d.price(),d.customPrice())).toList();
    }

    @Transactional
    public List<Day> updatePrices(UUID room, PriceUpdate request) {
        var price = request.price();
        if (request.weekendsOnly() == null || (price != null && (price.signum() <= 0
                || price.compareTo(BigDecimal.valueOf(1_000_000_000)) > 0 || price.stripTrailingZeros().scale() > 0)))
            throw new BusinessException(VALIDATION_ERROR);
        var partner = authorize(room,request.from(),request.until(),true);
        rooms.updatePrices(room,partner,request);
        return rooms.days(room,request.from(),request.until(),policy.now());
    }
}
