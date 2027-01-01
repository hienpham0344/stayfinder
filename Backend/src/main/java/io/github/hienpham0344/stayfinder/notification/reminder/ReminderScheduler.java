package io.github.hienpham0344.stayfinder.notification.reminder;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name="stayfinder.scheduling.enabled",havingValue="true",matchIfMissing=true)
public class ReminderScheduler {
    private final BookingReminder reminders;

    @Scheduled(fixedDelayString = "${stayfinder.notification.reminder-delay-ms:60000}")
    public void tick() {
        reminders.sendDue();
    }
}
