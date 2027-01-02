package io.github.hienpham0344.stayfinder.admin.service;

import io.github.hienpham0344.stayfinder.accommodation.entity.Accommodation;
import io.github.hienpham0344.stayfinder.admin.repository.AccommodationSuspensionRepository;
import io.github.hienpham0344.stayfinder.admin.repository.AccommodationSuspensionRepository.DetailRow;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class SuspensionTransfer {
    private final JdbcTemplate db;

    public SuspensionTransfer(JdbcTemplate db) {
        this.db = db;
    }

    // The suspension transaction already owns both property locks and the affected bookings.
    @Transactional(propagation = Propagation.MANDATORY)
    public void transfer(Accommodation replacement, List<AccommodationSuspensionRepository.DetailRow> details) {
        if (replacement.getStatus() != AccommodationStatus.ACTIVE)
            throw new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE);
        if (details.isEmpty()) return;

        // Wait for calendar and booking writers before taking the availability statement's snapshot.
        var locked = db.queryForList("""
                select id from room where accommodation_id=? and status='available'
                order by id for update
                """, UUID.class, replacement.getId());
        UUID[] ids = details.stream().map(DetailRow::detailId).toArray(UUID[]::new);
        Map<UUID, List<UUID>> choices = new HashMap<>();
        db.query("""
                select d.id, r.id from booking_details d cross join room r
                where d.id=any(?) and d.stay_status='EXPECTED'
                  and r.id=any(?) and r.capacity>=d.guests
                  and not exists (select 1 from room_calendar c where c.room_id=r.id
                      and c.night>=d.check_in_date and c.night<d.check_out_date)
                  and not exists (select 1 from booking_change_holds h
                      where h.status in ('PENDING','REFUND_PENDING') and h.expires_at>current_timestamp
                      and (h.detail_id=d.id or (h.room_id=r.id
                          and h.check_in<d.check_out_date and h.check_out>d.check_in_date)))
                  and not exists (select 1 from booking_details other where other.physical_room_id=r.id
                      and other.check_in_date<d.check_out_date and other.check_out_date>d.check_in_date
                      and other.claim_window && d.claim_window)
                order by r.capacity,r.id
                """, rs -> {
            choices.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                    .add(rs.getObject(2, UUID.class));
        }, ids, locked.toArray(UUID[]::new));

        var assignments = assign(details, choices);
        UUID destination = UUID.randomUUID();
        db.update("""
                insert into accommodation_snapshot(id,accommodation_id,name,address)
                select ?,id,name,address from accommodations where id=? and status='active'
                """, destination, replacement.getId());
        UUID[] snapshots = new UUID[ids.length];
        for (int i = 0; i < ids.length; i++) {
            snapshots[i] = UUID.randomUUID();
            db.update("""
                    insert into room_snapshot(id,room_id,name,description,price)
                    select ?,r.id,r.name,r.description,s.price from room r
                    join booking_details d on d.id=? join room_snapshot s on s.id=d.room_snapshot_id
                    where r.id=?
                    """, snapshots[i], ids[i], assignments.get(ids[i]));
        }

        // One statement so the partner ownership rollup is rebuilt only once.
        db.queryForObject("select set_config('stayfinder.transfer_snapshot',?,true)", String.class, destination.toString());
        int moved = db.update("""
                update booking_details d set accommodation_snapshot_id=?, room_snapshot_id=m.snapshot
                from unnest(?::uuid[],?::uuid[]) m(detail,snapshot)
                where d.id=m.detail and d.stay_status='EXPECTED'
                """, destination, ids, snapshots);
        db.queryForObject("select set_config('stayfinder.transfer_snapshot','',true)", String.class);
        if (moved != ids.length) throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
    }

    private Map<UUID, UUID> assign(List<DetailRow> details, Map<UUID, List<UUID>> choices) {
        var ordered = new ArrayList<>(details);
        ordered.sort(Comparator.comparingInt(d -> choices.getOrDefault(d.detailId(), List.of()).size()));
        Map<UUID, List<DetailRow>> reserved = new HashMap<>();
        Map<UUID, UUID> assignments = new HashMap<>();
        for (var detail : ordered) {
            UUID room = choices.getOrDefault(detail.detailId(), List.of()).stream()
                    .filter(id -> reserved.getOrDefault(id, List.of()).stream().noneMatch(other ->
                            other.checkIn().isBefore(detail.checkOut()) && other.checkOut().isAfter(detail.checkIn())))
                    .findFirst().orElseThrow(() -> new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE));
            reserved.computeIfAbsent(room, k -> new ArrayList<>()).add(detail);
            assignments.put(detail.detailId(), room);
        }
        return assignments;
    }
}
