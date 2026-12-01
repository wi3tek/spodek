package pl.backend.spodek.security;

import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.regex.Pattern;

/**
 * Wspólna walidacja i sanityzacja danych wejściowych pod kątem XSS, CSS injection i SSRF.
 */
public final class InputSanitizer {

    private static final Pattern UNSAFE_URL_CHARS = Pattern.compile("[\\s\"'()<>\\\\`]");
    private static final Pattern HEX_COLOR_PATTERN = Pattern.compile("^#[0-9a-fA-F]{3,8}$");
    private static final Pattern SAFE_SHARE_CODE = Pattern.compile("^[A-Za-z0-9]{6,12}$");

    private InputSanitizer() {}

    public static String normalizeHttpUrl(String rawUrl, String fieldLabel, int maxLength) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return null;
        }
        String trimmed = rawUrl.trim();
        if (trimmed.length() > maxLength) {
            throw new IllegalArgumentException(fieldLabel + " przekracza maksymalną długość (" + maxLength + " znaków).");
        }
        if (UNSAFE_URL_CHARS.matcher(trimmed).find()) {
            throw new IllegalArgumentException(fieldLabel + " zawiera niedozwolone znaki.");
        }

        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException(fieldLabel + " ma nieprawidłowy format URL.");
        }

        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        if (!"https".equals(scheme) && !"http".equals(scheme)) {
            throw new IllegalArgumentException(fieldLabel + " musi zaczynać się od https:// lub http://.");
        }
        if (uri.getUserInfo() != null && !uri.getUserInfo().isBlank()) {
            throw new IllegalArgumentException(fieldLabel + " nie może zawierać poświadczeń w URL.");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException(fieldLabel + " wymaga prawidłowej nazwy hosta.");
        }
        if (isPrivateOrLoopbackLiteral(host)) {
            throw new IllegalArgumentException(fieldLabel + " wskazuje na niedozwolony adres lokalny.");
        }
        return uri.toASCIIString();
    }

    public static String trimBounded(String raw, String fieldLabel, int maxLength, boolean required) {
        if (raw == null || raw.isBlank()) {
            if (required) {
                throw new IllegalArgumentException(fieldLabel + " jest wymagane.");
            }
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.length() > maxLength) {
            throw new IllegalArgumentException(fieldLabel + " może mieć maksymalnie " + maxLength + " znaków.");
        }
        return trimmed;
    }

    public static String normalizeHexColor(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        if (!HEX_COLOR_PATTERN.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("Nieprawidłowy format koloru HEX: " + trimmed);
        }
        return trimmed;
    }

    public static boolean isValidCodeFormat(String code) {
        return code != null && SAFE_SHARE_CODE.matcher(code.trim()).matches();
    }

    private static boolean isPrivateOrLoopbackLiteral(String host) {
        String lower = host.toLowerCase();
        if ("localhost".equals(lower) || lower.endsWith(".local") || lower.endsWith(".internal")) {
            return true;
        }
        // Sprawdzamy literały IPv4 / IPv6 bez blokującego zapytania DNS podczas prostego zapisu URL
        boolean looksLikeIpLiteral = lower.matches("^\\d{1,3}(\\.\\d{1,3}){3}$") || lower.contains(":");
        if (!looksLikeIpLiteral) {
            return false;
        }
        try {
            InetAddress addr = InetAddress.getByName(host);
            return addr.isAnyLocalAddress()
                    || addr.isLoopbackAddress()
                    || addr.isLinkLocalAddress()
                    || addr.isSiteLocalAddress()
                    || addr.isMulticastAddress();
        } catch (UnknownHostException ex) {
            return true;
        }
    }
}
