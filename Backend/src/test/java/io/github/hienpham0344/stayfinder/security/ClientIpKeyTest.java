package io.github.hienpham0344.stayfinder.security;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

class ClientIpKeyTest {
    @Test
    void ipv4IsKeptAsIs() {
        assertEquals("203.0.113.9", ClientIpKey.of("203.0.113.9"));
    }

    @Test
    void ipv4MappedIpv6CollapsesToIpv4() {
        assertEquals("203.0.113.9", ClientIpKey.of("::ffff:203.0.113.9"));
        assertEquals("203.0.113.9", ClientIpKey.of("0:0:0:0:0:ffff:cb00:7109"));
    }

    @Test
    void ipv6UsesSlash64AndStripsZone() {
        String key = ClientIpKey.of("2001:db8:1:2:3:4:5:6");
        assertEquals(key, ClientIpKey.of("2001:0DB8:1:2::9%eth0"));
        assertEquals(key, ClientIpKey.of("[2001:db8:1:2:ffff::1]"));
        assertNotEquals(key, ClientIpKey.of("2001:db8:1:3::1"));
    }

    @Test
    void garbageNeverResolvesHostnames() {
        assertEquals("unknown", ClientIpKey.of(null));
        assertEquals("unknown", ClientIpKey.of(""));
        assertEquals("unknown", ClientIpKey.of("example.com"));
        assertEquals("unknown", ClientIpKey.of("999.1.1.1"));
    }
}
