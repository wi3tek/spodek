package pl.backend.spodek.security;

import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.util.Locale;

import static org.springframework.http.HttpStatus.BAD_GATEWAY;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

/**
 * Centralna walidacja URL oraz adresów IP chroniąca przed SSRF (w tym przed DNS rebinding i IPv4-mapped IPv6).
 */
public final class SsrfGuard {

    private SsrfGuard() {}

    public static URI validateExternalHttpsUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "Brak parametru url");
        }

        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy adres URL");
        }

        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        if (!"https".equals(scheme)) {
            throw new ResponseStatusException(BAD_REQUEST, "Dozwolone są wyłącznie bezpieczne adresy HTTPS");
        }

        if (uri.getUserInfo() != null && !uri.getUserInfo().isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "URL nie może zawierać poświadczeń");
        }

        int port = uri.getPort();
        if (port != -1 && port != 443) {
            throw new ResponseStatusException(BAD_REQUEST, "Niedozwolony port docelowy");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank() || isForbiddenHostName(host)) {
            throw new ResponseStatusException(BAD_REQUEST, "Nieprawidłowy lub niedozwolony host URL");
        }

        return uri;
    }

    public static InetAddress[] resolveAndValidateAddresses(String host) {
        if (host == null || host.isBlank() || isForbiddenHostName(host)) {
            throw new ResponseStatusException(BAD_REQUEST, "Niedozwolony host docelowy");
        }
        try {
            InetAddress[] addresses = InetAddress.getAllByName(host);
            if (addresses.length == 0) {
                throw new ResponseStatusException(BAD_REQUEST, "Nie można rozwiązać hosta");
            }
            for (InetAddress address : addresses) {
                if (isBlockedAddress(address)) {
                    throw new ResponseStatusException(BAD_REQUEST, "Niedozwolony adres docelowy");
                }
            }
            return addresses;
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new ResponseStatusException(BAD_GATEWAY, "Błąd rozwiązywania adresu docelowego");
        }
    }

    public static boolean isForbiddenHostName(String host) {
        String lower = host.trim().toLowerCase(Locale.ROOT);
        while (lower.endsWith(".")) {
            lower = lower.substring(0, lower.length() - 1);
        }
        return lower.isEmpty()
                || "localhost".equals(lower)
                || lower.endsWith(".localhost")
                || lower.endsWith(".local")
                || lower.endsWith(".internal")
                || lower.endsWith(".arpa");
    }

    public static boolean isBlockedAddress(InetAddress address) {
        if (address == null
                || address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return true;
        }

        byte[] bytes = address.getAddress();
        if (bytes.length == 4) {
            return isBlockedIpv4(bytes);
        }
        if (bytes.length == 16) {
            return isBlockedIpv6(bytes);
        }
        return true;
    }

    private static boolean isBlockedIpv4(byte[] bytes) {
        int b0 = bytes[0] & 0xFF;
        int b1 = bytes[1] & 0xFF;
        int b2 = bytes[2] & 0xFF;

        if (b0 == 0) return true;                                  // 0.0.0.0/8 (this network)
        if (b0 == 10) return true;                                 // 10.0.0.0/8
        if (b0 == 100 && b1 >= 64 && b1 <= 127) return true;       // 100.64.0.0/10 (CGNAT)
        if (b0 == 127) return true;                                // 127.0.0.0/8 (loopback)
        if (b0 == 169 && b1 == 254) return true;                   // 169.254.0.0/16 (link-local / cloud metadata)
        if (b0 == 172 && b1 >= 16 && b1 <= 31) return true;        // 172.16.0.0/12
        if (b0 == 192 && b1 == 0 && b2 == 0) return true;          // 192.0.0.0/24
        if (b0 == 192 && b1 == 0 && b2 == 2) return true;          // 192.0.2.0/24 (TEST-NET-1)
        if (b0 == 192 && b1 == 168) return true;                   // 192.168.0.0/16
        if (b0 == 198 && (b1 == 18 || b1 == 19)) return true;      // 198.18.0.0/15 (benchmarking)
        if (b0 == 198 && b1 == 51 && b2 == 100) return true;       // 198.51.100.0/24 (TEST-NET-2)
        if (b0 == 203 && b1 == 0 && b2 == 113) return true;        // 203.0.113.0/24 (TEST-NET-3)
        return b0 >= 224;                                          // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
    }

    private static boolean isBlockedIpv6(byte[] bytes) {
        int b0 = bytes[0] & 0xFF;
        int b1 = bytes[1] & 0xFF;

        if ((b0 & 0xFE) == 0xFC) return true;                      // fc00::/7 (ULA)
        if (b0 == 0xFE && (b1 & 0xC0) == 0x80) return true;        // fe80::/10 (link-local)
        if (b0 == 0xFE && (b1 & 0xC0) == 0xC0) return true;        // fec0::/10 (site-local)
        if (b0 == 0xFF) return true;                               // ff00::/8 (multicast)

        // Unspecified :: lub Loopback ::1
        boolean first12Zero = true;
        for (int i = 0; i < 12; i++) {
            if (bytes[i] != 0) {
                first12Zero = false;
                break;
            }
        }
        if (first12Zero) {
            // ::/96 (IPv4-compatible / :: / ::1)
            byte[] embeddedIpv4 = new byte[]{bytes[12], bytes[13], bytes[14], bytes[15]};
            if (isBlockedIpv4(embeddedIpv4)) {
                return true;
            }
        }

        // IPv4-mapped IPv6 ::ffff:0:0/96
        boolean isIpv4Mapped = true;
        for (int i = 0; i < 10; i++) {
            if (bytes[i] != 0) {
                isIpv4Mapped = false;
                break;
            }
        }
        if (isIpv4Mapped && (bytes[10] & 0xFF) == 0xFF && (bytes[11] & 0xFF) == 0xFF) {
            byte[] mappedIpv4 = new byte[]{bytes[12], bytes[13], bytes[14], bytes[15]};
            return isBlockedIpv4(mappedIpv4);
        }

        // NAT64 64:ff9b::/96
        if (b0 == 0x00 && b1 == 0x64 && (bytes[2] & 0xFF) == 0xFF && (bytes[3] & 0xFF) == 0x9B) {
            return true;
        }
        // Discard 100::/64
        if (b0 == 0x01 && b1 == 0x00 && bytes[2] == 0 && bytes[3] == 0
                && bytes[4] == 0 && bytes[5] == 0 && bytes[6] == 0 && bytes[7] == 0) {
            return true;
        }
        // Documentation 2001:db8::/32
        return b0 == 0x20 && b1 == 0x01 && (bytes[2] & 0xFF) == 0x0D && (bytes[3] & 0xFF) == 0xB8;
    }
}
