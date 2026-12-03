package io.github.hienpham0344.stayfinder.security;

import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.HexFormat;
import java.util.regex.Pattern;

/** Canonical rate-limit network key: IPv4 /32, IPv6 /64 (IPv4-mapped IPv6 collapses to IPv4). */
public final class ClientIpKey {
    static final String UNKNOWN = "unknown";
    private static final Pattern LITERAL = Pattern.compile("[0-9A-Fa-f:.]+(%[A-Za-z0-9_.\\-]+)?");

    private ClientIpKey() {
    }

    public static String of(String remoteAddress) {
        if (remoteAddress == null) return UNKNOWN;
        String value = remoteAddress.trim();
        if (value.startsWith("[") && value.endsWith("]")) value = value.substring(1, value.length() - 1);
        if (value.isEmpty() || !LITERAL.matcher(value).matches()) return UNKNOWN;
        int zone = value.indexOf('%');
        if (zone >= 0) value = value.substring(0, zone);
        if (value.isEmpty()) return UNKNOWN;
        try {
            // Only numeric literals reach here, so no DNS lookup is performed.
            InetAddress address = InetAddress.getByName(value);
            byte[] bytes = address.getAddress();
            if (address instanceof Inet4Address) return ipv4(bytes, 0);
            if (address instanceof Inet6Address) {
                if (isMappedIpv4(bytes)) return ipv4(bytes, 12);
                return HexFormat.of().formatHex(bytes, 0, 8).replaceAll("(.{4})(?=.)", "$1:") + "::/64";
            }
        } catch (UnknownHostException | RuntimeException exception) {
            return UNKNOWN;
        }
        return UNKNOWN;
    }

    private static boolean isMappedIpv4(byte[] bytes) {
        for (int i = 0; i < 10; i++) if (bytes[i] != 0) return false;
        return bytes[10] == (byte) 0xff && bytes[11] == (byte) 0xff;
    }

    private static String ipv4(byte[] bytes, int offset) {
        return (bytes[offset] & 0xff) + "." + (bytes[offset + 1] & 0xff) + "."
                + (bytes[offset + 2] & 0xff) + "." + (bytes[offset + 3] & 0xff);
    }
}
