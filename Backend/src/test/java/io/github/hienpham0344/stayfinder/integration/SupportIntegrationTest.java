package io.github.hienpham0344.stayfinder.integration;

import io.github.hienpham0344.stayfinder.common.enums.UserRole;
import io.github.hienpham0344.stayfinder.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfSystemProperty(named = "stayfinder.integration", matches = "true")
class SupportIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonMapper json;
    @Autowired JwtService jwt;

    final UUID guest = UUID.randomUUID(), stranger = UUID.randomUUID(), owner = UUID.randomUUID(),
            other = UUID.randomUUID(), admin = UUID.randomUUID(), booking = UUID.randomUUID(),
            first = UUID.randomUUID(), second = UUID.randomUUID();
    final Map<UUID, UserRole> roles = Map.of(guest, UserRole.CUSTOMER, stranger, UserRole.CUSTOMER,
            owner, UserRole.PARTNER, other, UserRole.PARTNER, admin, UserRole.ADMIN);

    final UUID property = UUID.randomUUID(), review = UUID.randomUUID();
    final String cases = "/api/support/cases";

    @BeforeEach
    void seed() {
        assertEquals("stayfinder_test", jdbc.queryForObject("select current_database()", String.class));
        roles.forEach((id, role) -> jdbc.update("""
                insert into users(id,full_name,email,role,created_at) values(?,'Tester',?,?,now())
                """, id, id + "@example.test", role.getValue()));
        UUID snapshot = UUID.randomUUID();
        jdbc.update("insert into accommodations(id,partner_id,name,status,created_at) values(?,?,'Hotel','active',now())", property, owner);
        jdbc.update("insert into accommodation_snapshot(id,accommodation_id,name) values(?,?,'Hotel')", snapshot, property);
        jdbc.update("""
                insert into bookings(id,user_id,status,subtotal,total_price,created_at)
                values(?,?,'confirmed',200000,200000,now())
                """, booking, guest);
        for (UUID detail : new UUID[]{first, second}) {
            UUID room = UUID.randomUUID(), roomSnapshot = UUID.randomUUID();
            jdbc.update("insert into room(id,accommodation_id,name,price,status,capacity) values(?,?,'Unit',100000,'available',2)", room, property);
            jdbc.update("insert into room_snapshot(id,room_id,name,price) values(?,?,'Unit',100000)", roomSnapshot, room);
            jdbc.update("""
                    insert into booking_details(id,booking_id,accommodation_snapshot_id,room_snapshot_id,
                        check_in_date,check_out_date,quantity,guests,subtotal)
                    values(?,?,?,?,date '2099-01-01',date '2099-01-02',1,1,100000)
                    """, detail, booking, snapshot, roomSnapshot);
        }
        jdbc.update("""
                insert into reviews(id,user_id,booking_id,accommodation_id,rating,comment,created_at)
                values(?,?,?,?,5,'Good',now())
                """, review, guest, booking, property);
    }

    @Test void historyIsPrivateAndOnlyAdminsDecide() throws Exception {
        var created = send(cases, guest, 200, Map.of("kind","DISPUTE","bookingId",booking,
                "subject","Refund","body","Please check","evidenceUrl","https://example.test/photo"));
        String id = created.path("ticket").path("id").asString();
        String path = cases + "/" + id;
        assertEquals("https://example.test/photo", created.at("/messages/0/evidenceUrl").asString());
        assertEquals(id, call(get(cases), guest, 200).at("/0/id").asString());
        assertEquals(0, call(get(cases), stranger, 200).size());
        assertTrue(call(get(cases), admin, 200).toString().contains(id));
        call(get(path), stranger, 404);
        send(path + "/messages", owner, 404, Map.of("body","Unrelated"));
        send(path + "/messages", guest, 403, Map.of("body","Close","status","RESOLVED"));
        send(path + "/messages", admin, 400, Map.of("body","Bad","evidenceUrl","javascript:alert(1)"));
        send(path + "/messages", admin, 200, Map.of("body","Checking","status","IN_PROGRESS"));
        send(path + "/messages", guest, 200, Map.of("body","Thank you"));
        var result = send(path + "/messages", admin, 200, Map.of("body","Done","status","RESOLVED"));
        assertEquals("RESOLVED", result.at("/ticket/status").asString());
        send(path + "/messages",guest,409,Map.of("body","Closed"));
        var history = call(get(path), guest, 200).path("messages");
        assertEquals(4, history.size());
        assertEquals("OPEN", history.at("/0/status").asString());
        assertTrue(history.at("/1/admin").asBoolean());
        assertFalse(history.at("/2/admin").asBoolean());
        assertEquals("IN_PROGRESS", history.at("/2/status").asString());
        assertEquals("RESOLVED", history.at("/3/status").asString());
        for (UUID recipient : new UUID[]{guest,admin,stranger}) {
            assertEquals(recipient.equals(stranger) ? 0 : 4, jdbc.queryForObject(
                    "select count(*) from inbox where recipient=? and case_id=? and booking_id=?",
                    Integer.class, recipient, UUID.fromString(id), booking));
        }
    }

    @Test void cancellationNotifiesOnlyTheGuestAndTheManagingPartnerOnce() {
        jdbc.update("update bookings set status='cancelled' where id=?",booking);
        jdbc.update("update bookings set status='cancelled' where id=?",booking);
        var recipients=jdbc.queryForList("""
                select recipient from inbox where booking_id=? and event_key like '%:cancelled'
                """,UUID.class,booking);
        assertEquals(2,recipients.size());
        assertTrue(recipients.containsAll(java.util.List.of(guest,owner)));
    }

    @Test void partnerCanDisputeOnlyItsOwnBookingAndInboxIsPrivate() throws Exception {
        Map<String,Object> draft=Map.of("kind","DISPUTE","subject","No show","body","Please verify","bookingId",booking);
        send(cases,other,404,draft);
        var created=send(cases,owner,200,draft);
        call(get(cases+"/"+created.at("/ticket/id").asString()),guest,404);
        String path="/api/notifications";
        String id=call(get(path),owner,200).at("/0/id").asString();
        String read=path+"/"+id+"/read";
        assertFalse(call(post(read),other,200).asBoolean());
        assertTrue(call(post(read),owner,200).asBoolean());
        assertTrue(call(post(read),owner,200).asBoolean());
        assertTrue(call(get(path),owner,200).at("/0/readAt").isString());
    }

    @Test void validatesTargetsAndRestrictsPartnerContacts() throws Exception {
        String path = "/api/support/bookings/" + booking + "/contacts";
        call(get(path), stranger, 404);
        assertEquals(owner + "@example.test", call(get(path), guest, 200).at("/0/email").asString());
        assertEquals(1, call(get(path), admin, 200).size());
        send(cases, stranger, 404, Map.of("kind","DISPUTE","subject","A","body","B","bookingId",booking));
        send(cases, guest, 400, Map.of("kind","DISPUTE","subject","A","body","B"));
        send(cases, guest, 400, Map.of("kind","HELP","subject","A","body"," "));
        send(cases, guest, 400, Map.of("kind","REVIEW","subject","A","body","B","targetId",property));
        send(cases, guest, 400, Map.of("kind","PROPERTY","subject","A","body","B","targetId",review));
        send(cases, guest, 200, Map.of("kind","PROPERTY","subject","A","body","B","targetId",property,"bookingId",booking));
        send(cases, guest, 200, Map.of("kind","REVIEW","subject","A","body","B","targetId",review));
        jdbc.update("update reviews set hidden=true where id=?", review);
        send(cases, guest, 400, Map.of("kind","REVIEW","subject","A","body","B","targetId",review));
    }

    @Test void pagesAreStableForTiedTimestamps() throws Exception {
        jdbc.update("""
                insert into support_cases(id,requester_id,kind,subject,status,updated_at)
                select gen_random_uuid(),?,'HELP','Question','OPEN',now() from generate_series(1,21)
                """, guest);
        var firstPage = call(get(cases), guest, 200);
        var next = call(get(cases + "?page=1"), guest, 200);
        assertEquals(20, firstPage.size());
        assertEquals(1, next.size());
        assertFalse(firstPage.toString().contains(next.at("/0/id").asString()));
        call(get(cases + "?page=-1"), guest, 400);
    }

    private JsonNode send(String path, UUID user, int status, Map<String, Object> body) throws Exception {
        return call(post(path).contentType("application/json").content(json.writeValueAsBytes(body)), user, status);
    }

    private JsonNode call(MockHttpServletRequestBuilder request, UUID id, int status) throws Exception {
        request.header("Authorization", "Bearer " + jwt.generateToken(id, id + "@example.test", roles.get(id), 0));
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return json.readTree(response.getContentAsString()).path("result");
    }
}
