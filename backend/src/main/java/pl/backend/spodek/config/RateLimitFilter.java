package pl.backend.spodek.config;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import jakarta.annotation.Nonnull;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.InetAddress;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private final Cache<String, AtomicInteger> loginCounters = Caffeine.newBuilder()
            .expireAfterWrite(1, TimeUnit.MINUTES)
            .maximumSize(10_000)
            .build();

    private final Cache<String, AtomicInteger> publicCounters = Caffeine.newBuilder()
            .expireAfterWrite(1, TimeUnit.MINUTES)
            .maximumSize(20_000)
            .build();

    @Override
    protected void doFilterInternal(
            @Nonnull HttpServletRequest request,
            @Nonnull HttpServletResponse response,
            @Nonnull FilterChain filterChain
    ) throws ServletException, IOException {
        String path = normalizePath(request.getRequestURI());
        String method = request.getMethod();
        String clientIp = extractClientIp(request);

        if (("/api/auth/login".equals(path) || "/api/auth/google".equals(path))
                && isRateLimited(loginCounters, clientIp, 15)) {
            writeTooManyRequests(response);
            return;
        }

        if ("/api/auth/onboarding".equals(path)
                && isRateLimited(loginCounters, "onb:" + clientIp, 10)) {
            writeTooManyRequests(response);
            return;
        }

        if ("/api/auth/refresh".equals(path) && isRateLimited(loginCounters, "ref:" + clientIp, 30)) {
            writeTooManyRequests(response);
            return;
        }

        if ((path.startsWith("/api/public/leagues/share/") || path.startsWith("/api/leagues/share/"))
                && isRateLimited(publicCounters, "share:" + clientIp, 25)) {
            writeTooManyRequests(response);
            return;
        }

        if (path.startsWith("/api/public/live/stream/") && isRateLimited(publicCounters, "sse:" + clientIp, 20)) {
            writeTooManyRequests(response);
            return;
        }

        if ((path.startsWith("/api/public/live/stats/")
                || path.startsWith("/api/public/live/team-stats/")
                || path.startsWith("/api/public/live/milestones/")
                || path.startsWith("/api/public/live/cup-"))
                && isRateLimited(publicCounters, "pubheavy:" + clientIp, 45)) {
            writeTooManyRequests(response);
            return;
        }

        if (path.startsWith("/api/public/live/") && isRateLimited(publicCounters, "pub:" + clientIp, 120)) {
            writeTooManyRequests(response);
            return;
        }

        if ("POST".equalsIgnoreCase(method) && "/api/matches".equals(path)
                && isRateLimited(publicCounters, "mcreate:" + clientIp, 40)) {
            writeTooManyRequests(response);
            return;
        }

        if ("POST".equalsIgnoreCase(method) && "/api/matchmaking/suggest".equals(path)
                && isRateLimited(publicCounters, "mmsug:" + clientIp, 30)) {
            writeTooManyRequests(response);
            return;
        }

        if ("POST".equalsIgnoreCase(method) && path.startsWith("/api/support/threads")
                && isRateLimited(publicCounters, "sup:" + clientIp, 15)) {
            writeTooManyRequests(response);
            return;
        }

        if ("POST".equalsIgnoreCase(method) && path.matches("^/api/matches/[^/]+/comments$")
                && isRateLimited(publicCounters, "cmt:" + clientIp, 30)) {
            writeTooManyRequests(response);
            return;
        }

        if ("POST".equalsIgnoreCase(method) && path.matches("^/api/teams/league/[^/]+/quick$")
                && isRateLimited(publicCounters, "teamq:" + clientIp, 10)) {
            writeTooManyRequests(response);
            return;
        }

        if ("GET".equalsIgnoreCase(method) && "/api/friends/search".equals(path)
                && isRateLimited(publicCounters, "fsearch:" + clientIp, 30)) {
            writeTooManyRequests(response);
            return;
        }

        if ("POST".equalsIgnoreCase(method) && "/api/friends/requests".equals(path)
                && isRateLimited(publicCounters, "freq:" + clientIp, 20)) {
            writeTooManyRequests(response);
            return;
        }

        if ("GET".equalsIgnoreCase(method) && path.matches("^/api/leagues/[^/]+/(addable-players|candidate-users)$")
                && isRateLimited(publicCounters, "lcand:" + clientIp, 30)) {
            writeTooManyRequests(response);
            return;
        }

        if ("POST".equalsIgnoreCase(method)
                && ("/api/player-claims/push".equals(path) || "/api/player-claims/pull".equals(path))
                && isRateLimited(publicCounters, "claim:" + clientIp, 20)) {
            writeTooManyRequests(response);
            return;
        }

        if ("GET".equalsIgnoreCase(method) && "/api/admin/logo-proxy".equals(path)
                && isRateLimited(publicCounters, "lproxy:" + clientIp, 30)) {
            writeTooManyRequests(response);
            return;
        }

        if (path.startsWith("/api/auth/")) {
            response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            response.setHeader("Pragma", "no-cache");
        }

        filterChain.doFilter(request, response);
    }

    private static String normalizePath(String rawUri) {
        if (rawUri == null || rawUri.isEmpty()) {
            return "/";
        }
        int semicolonIdx = rawUri.indexOf(';');
        String cleaned = semicolonIdx >= 0 ? rawUri.substring(0, semicolonIdx) : rawUri;
        cleaned = cleaned.replaceAll("/+", "/");
        if (cleaned.length() > 1 && cleaned.endsWith("/")) {
            cleaned = cleaned.substring(0, cleaned.length() - 1);
        }
        return cleaned;
    }

    private boolean isRateLimited(Cache<String, AtomicInteger> cache, String key, int maxPerMinute) {
        AtomicInteger count = cache.get(key, k -> new AtomicInteger(0));
        return count != null && count.incrementAndGet() > maxPerMinute;
    }

    private void writeTooManyRequests(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("{\"message\":\"Zbyt wiele żądań. Spróbuj ponownie za chwilę.\"}");
    }

    public static String extractClientIp(HttpServletRequest request) {
        String remote = request.getRemoteAddr() != null ? request.getRemoteAddr().trim() : "unknown";
        if (isTrustedProxy(remote)) {
            String cfIp = request.getHeader("CF-Connecting-IP");
            if (cfIp != null && !cfIp.isBlank() && isPlausibleIpLiteral(cfIp.trim()) && !isTrustedProxy(cfIp.trim())) {
                return cfIp.trim();
            }
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                // Idąc od prawej pomijamy kolejne zaufane proxy, aby uodpornić się na spoofing początku X-Forwarded-For
                String[] hops = forwarded.split(",");
                String fallback = null;
                for (int i = hops.length - 1; i >= 0; i--) {
                    String hop = hops[i].trim();
                    if (!isPlausibleIpLiteral(hop)) {
                        continue;
                    }
                    if (fallback == null) {
                        fallback = hop;
                    }
                    if (!isTrustedProxy(hop)) {
                        return hop;
                    }
                }
                if (fallback != null) {
                    return fallback;
                }
            }
        }
        return remote;
    }

    private static boolean isTrustedProxy(String remote) {
        if (remote == null || remote.isBlank() || !isPlausibleIpLiteral(remote)) {
            return false;
        }
        try {
            InetAddress addr = InetAddress.getByName(remote);
            if (addr.isLoopbackAddress() || addr.isSiteLocalAddress() || addr.isLinkLocalAddress()) {
                return true;
            }
            byte[] bytes = addr.getAddress();
            // RFC 6598 CGNAT (100.64.0.0/10) — używane m.in. przez wewnętrzne proxy Railway
            if (bytes.length == 4 && (bytes[0] & 0xFF) == 100 && (bytes[1] & 0xC0) == 64) {
                return true;
            }
            // IPv6 ULA (fc00::/7)
            return bytes.length == 16 && (bytes[0] & 0xFE) == 0xFC;
        } catch (Exception ex) {
            return false;
        }
    }

    private static boolean isPlausibleIpLiteral(String candidate) {
        return candidate.length() <= 45 && candidate.matches("^[0-9a-fA-F:.]+$");
    }
}
