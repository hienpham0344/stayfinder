package io.github.hienpham0344.stayfinder.support;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static io.github.hienpham0344.stayfinder.support.SupportController.*;

@Repository
@RequiredArgsConstructor
class SupportRepository {
    private final JdbcTemplate jdbc;

    record OwnedTicket(UUID requester, Ticket ticket) {}

    private Ticket ticket(ResultSet row, int index) throws SQLException {
        return new Ticket(row.getObject("id", UUID.class), Kind.valueOf(row.getString("kind")),
                Status.valueOf(row.getString("status")), row.getString("subject"),
                row.getObject("booking_id", UUID.class), row.getObject("target_id", UUID.class),
                row.getTimestamp("updated_at").toInstant());
    }

    List<Ticket> list(UUID user, boolean admin, int page) {
        return jdbc.query("""
                select * from support_cases where requester_id=? or ?
                order by updated_at desc, id desc limit 20 offset ?
                """, this::ticket, user, admin, 20L * page);
    }

    Optional<OwnedTicket> find(UUID id, UUID user, boolean admin, boolean lock) {
        return jdbc.query("select * from support_cases where id=? and (requester_id=? or ?)"
                        + (lock ? " for update" : ""),
                (row, i) -> new OwnedTicket(row.getObject("requester_id", UUID.class), ticket(row, i)),
                id, user, admin).stream().findFirst();
    }

    List<Message> messages(UUID id) {
        return jdbc.query("select * from support_messages where case_id=? order by sequence_no",
                (row, i) -> new Message(row.getObject("id", UUID.class), row.getBoolean("is_admin"),
                        row.getString("body"), row.getString("evidence_url"), row.getTimestamp("created_at").toInstant(),
                        Status.valueOf(row.getString("status"))), id);
    }

    void create(UUID id, UUID requester, Create request) {
        jdbc.update("""
                insert into support_cases(id,requester_id,kind,subject,booking_id,target_id,status)
                values(?,?,?,?,?,?,'OPEN')
                """, id, requester, request.kind().name(), request.subject().strip(), request.bookingId(), request.targetId());
    }

    void append(UUID id, UUID message, UUID author, boolean admin, String body, String evidence, Status status) {
        jdbc.update("""
                insert into support_messages(id,case_id,author_id,is_admin,body,evidence_url,status)
                values(?,?,?,?,?,?,?)
                """, message, id, author, admin, body.strip(), evidence, status.name());
        jdbc.update("update support_cases set status=?, updated_at=clock_timestamp() where id=?", status.name(), id);
    }

    List<UUID> admins() {
        return jdbc.queryForList("select id from users where enabled and role='admin' order by id", UUID.class);
    }

    boolean managesBooking(UUID booking, UUID partner) {
        return jdbc.queryForObject("""
                select exists(select 1 from booking_details d
                  join accommodation_snapshot s on s.id=d.accommodation_snapshot_id
                  join accommodations a on a.id=s.accommodation_id
                  where d.booking_id=? and a.partner_id=?)
                """,Boolean.class,booking,partner);
    }

    Optional<String> bookingStatus(UUID booking, UUID user, boolean admin) {
        return jdbc.queryForList("select status from bookings where id=? and (user_id=? or ?)",
                String.class, booking, user, admin).stream().findFirst();
    }

    boolean property(UUID target, UUID booking, boolean admin) {
        return jdbc.queryForObject("""
                select exists(select 1 from accommodations a where a.id=? and (a.status='active' or ?)
                    and (cast(? as uuid) is null or exists(
                        select 1 from booking_details d join accommodation_snapshot s on s.id=d.accommodation_snapshot_id
                        where d.booking_id=? and s.accommodation_id=a.id)))
                """, Boolean.class, target, admin, booking, booking);
    }

    boolean review(UUID target, UUID booking, boolean admin) {
        return jdbc.queryForObject("""
                select exists(select 1 from reviews r join accommodations a on a.id=r.accommodation_id
                    where r.id=? and ((not r.hidden and a.status='active') or ?)
                    and (cast(? as uuid) is null or r.booking_id=?))
                """, Boolean.class, target, admin, booking, booking);
    }

    List<Contact> contacts(UUID booking) {
        return jdbc.query("""
                select distinct u.full_name,u.email,u.phone from booking_details d
                join accommodation_snapshot s on s.id=d.accommodation_snapshot_id
                join accommodations a on a.id=s.accommodation_id
                join users u on u.id=a.partner_id
                where d.booking_id=? and u.enabled and u.role='partner'
                order by u.full_name,u.email
                """, (row, i) -> new Contact(row.getString(1), row.getString(2), row.getString(3)), booking);
    }
}
