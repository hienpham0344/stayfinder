package io.github.hienpham0344.stayfinder.notification;

import io.github.hienpham0344.stayfinder.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class Inbox {
    private final InboxRepository repository;
    public record Notice(UUID id,String title,String body,UUID bookingId,UUID caseId,
                         Instant createdAt,Instant readAt,String deliveryStatus) {}

    public void send(UUID recipient,String key,String title,String body,UUID bookingId,UUID caseId) {
        repository.deliver(recipient,key,title,body,bookingId,caseId);
    }

    public List<Notice> list(int page) {
        return repository.page(CurrentUser.require().id(),page);
    }

    public boolean markRead(UUID id) {
        return repository.read(CurrentUser.require().id(),id);
    }
}
