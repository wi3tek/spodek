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
        String path = request.getRequestURI();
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

        if (path.startsWith("/api/public/live/") && isRateLimited(publicCounters, "pub:" + clientIp, 120)) {
            writeTooManyRequests(response);
            return;
        }

        if (("POST".equalsIgnoreCase(request.getMethod()) && path.startsWith("/api/support/threads"))
                && isRateLimited(publicCounters, "sup:" + clientIp, 15)) {
            writeTooManyRequests(response);
            return;
        }

        if (("POST".equalsIgnoreCase(request.getMethod()) && path.matches("^/api/matches/[^/]+/comments$"))
                && isRateLimited(publicCounters, "cmt:" + clientIp, 30)) {
            writeTooManyRequests(response);
            return;
        }

        if (("POST".equalsIgnoreCase(request.getMethod()) && path.matches("^/api/teams/league/[^/]+/quick$"))
                && isRateLimited(publicCounters, "teamq:" + clientIp, 10)) {
            writeTooManyRequests(response);
            return;
        }

        if (path.startsWith("/api/auth/")) {
            response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            response.setHeader("Pragma", "no-cache");
        }

        filterChain.doFilter(request, response);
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
            if (cfIp != null && !cfIp.isBlank() && isPlausibleIpLiteral(cfIp.trim())) {
                return remote + "|" + cfIp.trim();
            }
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                String firstHop = forwarded.split(",")[0].trim();
                if (isPlausibleIpLiteral(firstHop)) {
                    return remote + "|" + firstHop;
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
            return addr.isLoopbackAddress() || addr.isSiteLocalAddress() || addr.isLinkLocalAddress();
        } catch (Exception ex) {
            return false;
        }
    }

    private static boolean isPlausibleIpLiteral(String candidate) {
        return candidate.length() <= 45 && candidate.matches("^[0-9a-fA-F:.]+$");
    }
}
