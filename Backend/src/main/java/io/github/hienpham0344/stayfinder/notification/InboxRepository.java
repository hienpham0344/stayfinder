package io.github.hienpham0344.stayfinder.notification;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.util.*;

@Repository
@RequiredArgsConstructor
class InboxRepository {
    private final JdbcTemplate db;

    void deliver(UUID recipient,String key,String title,String body,UUID bookingId,UUID caseId) {
        db.update("""
            insert into inbox(recipient,event_key,title,body,booking_id,case_id)
            values(?,?,?,?,?,?) on conflict(recipient,event_key) do nothing
            """, recipient,key,title,body,bookingId,caseId);
    }

    List<Inbox.Notice> page(UUID user,int page) {
        return db.query("""
            select id,title,body,booking_id,case_id,created_at,read_at,delivery_status
            from inbox where recipient=? order by created_at desc,id desc limit 20 offset ?
            """, (rs,i) -> {
                var read = rs.getTimestamp("read_at");
                return new Inbox.Notice(rs.getObject("id",UUID.class),rs.getString("title"),rs.getString("body"),
                    rs.getObject("booking_id",UUID.class),rs.getObject("case_id",UUID.class),
                    rs.getTimestamp("created_at").toInstant(),read==null?null:read.toInstant(),rs.getString("delivery_status"));
            },user,20L*page);
    }

    boolean read(UUID user,UUID id) {
        return db.update("update inbox set read_at=coalesce(read_at,now()) where recipient=? and id=?",user,id)==1;
    }
}
