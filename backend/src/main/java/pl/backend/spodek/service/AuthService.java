package pl.backend.spodek.service;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.JwtService;
import pl.backend.spodek.dto.AuthConfigResponse;
import pl.backend.spodek.dto.LoginRequest;
import pl.backend.spodek.dto.LoginResponse;
import pl.backend.spodek.dto.OnboardingRequest;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.RefreshToken;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.RefreshTokenRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.GoogleTokenVerifierService;
import pl.backend.spodek.security.LeagueAccessService;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    public static final String REFRESH_COOKIE_NAME = "spoda_refresh";
    public static final String CSRF_HEADER_NAME = "X-Requested-With";
    private static final long REFRESH_REUSE_GRACE_SECONDS = 5L;

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final GoogleTokenVerifierService googleTokenVerifierService;
    private final CacheManager cacheManager;
    private final AliasPolicyService aliasPolicyService;
    private final PlayerRepository playerRepository;
    private final LeagueAccessService leagueAccessService;
    private final AppSettingsService appSettingsService;

    private final SecureRandom secureRandom = new SecureRandom();

    @Value("${app.auth.google-client-id:}")
    private String googleClientId;

    @Value("${app.auth.local-login-enabled:false}")
    private boolean localLoginEnabled;

    @Value("${app.auth.cookie-secure:true}")
    private boolean cookieSecure;

    @Value("${app.auth.cookie-domain:}")
    private String cookieDomain;

    @Value("${jwt.refresh-expiration-ms:604800000}")
    private long refreshExpirationMs;

    @Value("${app.admin.emails:}")
    private String adminEmails;

    @Value("${app.admin.email:}")
    private String adminEmail;

    @Value("${app.cors.allowed-origins}")
    private List<String> allowedOrigins;

    @Value("${app.cup.enabled:false}")
    private boolean cupEnabled;

    public AuthConfigResponse getAuthConfig() {
        return new AuthConfigResponse(
                googleClientId,
                localLoginEnabled,
                appSettingsService.isUseTeamShield(),
                cupEnabled,
                appSettingsService.getPlayerAvatarShape()
        );
    }

    public void validateCsrfRequest(HttpServletRequest request) {
        String requestedWith = request.getHeader(CSRF_HEADER_NAME);
        if (requestedWith == null || requestedWith.isBlank()) {
            throw new AccessDeniedException("Brak wymaganego nagłówka bezpieczeństwa");
        }

        String origin = request.getHeader(HttpHeaders.ORIGIN);
        if (origin != null && !origin.isBlank()) {
            if (!isAllowedOrigin(origin)) {
                throw new AccessDeniedException("Niedozwolone źródło żądania");
            }
            return;
        }

        String referer = request.getHeader(HttpHeaders.REFERER);
        if (referer != null && !referer.isBlank() && !isAllowedReferer(referer)) {
            throw new AccessDeniedException("Niedozwolony adres odsyłający żądania");
        }
    }

    private boolean isAllowedOrigin(String origin) {
        String normalizedOrigin = origin.trim();
        return allowedOrigins != null && allowedOrigins.stream()
                .map(String::trim)
                .anyMatch(o -> o.equalsIgnoreCase(normalizedOrigin));
    }

    private boolean isAllowedReferer(String referer) {
        String normalizedReferer = referer.trim().toLowerCase();
        return allowedOrigins != null && allowedOrigins.stream()
                .map(o -> o.trim().toLowerCase())
                .filter(o -> !o.isBlank())
                .anyMatch(o -> normalizedReferer.equals(o) || normalizedReferer.startsWith(o + "/"));
    }

    public LoginResponse authenticateLocal(LoginRequest request, HttpServletResponse response) {
        if (!localLoginEnabled) {
            throw new AccessDeniedException("Logowanie hasłem jest wyłączone. Użyj logowania przez Google.");
        }

        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.login(), request.password())
        );

        AppUser user = userRepository.findByEmailOrName(request.login(), request.login())
                .orElseThrow(() -> new BadCredentialsException("Nieprawidłowe dane logowania"));

        return issueSession(user, response);
    }

    public LoginResponse authenticateWithGoogle(String idToken, HttpServletResponse response) {
        GoogleTokenVerifierService.GoogleUserInfo googleUser = googleTokenVerifierService.verify(idToken);
        boolean shouldBeAdmin = isPredefinedAdmin(googleUser.email());

        AppUser user = userRepository.findByGoogleSub(googleUser.sub())
                .or(() -> userRepository.findByEmailIgnoreCase(googleUser.email()))
                .map(existing -> linkAndSyncExistingUser(existing, googleUser, shouldBeAdmin))
                .orElseGet(() -> createGoogleUser(googleUser, shouldBeAdmin));

        evictUserDetailsCache(user);
        String oneTimeGivenName = !user.isOnboardingDone() ? googleUser.givenName() : null;
        return issueSession(user, oneTimeGivenName, response);
    }

    public LoginResponse refreshSession(String rawRefreshToken, HttpServletResponse response) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new BadCredentialsException("Brak tokena odświeżającego");
        }

        String tokenHash = hashToken(rawRefreshToken);
        RefreshToken existing = refreshTokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> {
                    clearRefreshCookie(response);
                    return new BadCredentialsException("Nieprawidłowa sesja");
                });

        Instant now = Instant.now();

        if (existing.isRevoked()) {
            boolean withinGraceWindow = existing.getRevokedAt() != null
                    && existing.getRevokedAt().isAfter(now.minusSeconds(REFRESH_REUSE_GRACE_SECONDS));
            if (withinGraceWindow) {
                log.debug("Concurrent refresh attempt within grace window for user {}", existing.getUserId());
                throw new IllegalStateException("Odświeżanie sesji w toku");
            }

            // Wykrycie ponownego użycia unieważnionego tokena - unieważniamy wszystkie sesje użytkownika
            log.warn("Refresh token reuse detected for user {} - revoking all sessions", existing.getUserId());
            refreshTokenRepository.deleteByUserId(existing.getUserId());
            clearRefreshCookie(response);
            throw new BadCredentialsException("Sesja została unieważniona");
        }

        if (existing.getExpiresAt().isBefore(now)) {
            refreshTokenRepository.delete(existing);
            clearRefreshCookie(response);
            throw new BadCredentialsException("Sesja wygasła");
        }

        existing.setRevoked(true);
        existing.setRevokedAt(now);
        refreshTokenRepository.save(existing);

        AppUser user = userRepository.findById(existing.getUserId())
                .orElseThrow(() -> {
                    clearRefreshCookie(response);
                    return new BadCredentialsException("Użytkownik nie istnieje");
                });

        return issueSession(user, response);
    }

    public void logout(String rawRefreshToken, HttpServletResponse response) {
        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            refreshTokenRepository.findByTokenHash(hashToken(rawRefreshToken))
                    .ifPresent(token -> {
                        token.setRevoked(true);
                        token.setRevokedAt(null);
                        refreshTokenRepository.save(token);
                    });
        }
        clearRefreshCookie(response);
    }

    /**
     * Onboarding bez ścieżki "grałem już wcześniej" - powiązanie z profilem gościa odbywa się wyłącznie
     * przez prośbę o przejęcie (PlayerClaimService). Pola playedBefore/requestedPlayerAlias/description są ignorowane.
     */
    public LoginResponse completeOnboarding(OnboardingRequest request, HttpServletResponse response) {
        AppUser user = leagueAccessService.getCurrentUser();
        String nickname = aliasPolicyService.validateAlias(request.nickname());
        if (nickname.length() < 2) {
            throw new IllegalArgumentException("Nick musi mieć co najmniej 2 znaki.");
        }
        aliasPolicyService.assertGlobalAliasFree(nickname, user.getId());

        Player player = playerRepository.findFirstByUserId(user.getId()).orElseGet(() -> {
            Player created = new Player();
            created.setUserId(user.getId());
            created.setImageUrl(user.getAvatarUrl());
            return created;
        });
        aliasPolicyService.changeGlobalAlias(user, player, nickname);

        if (request.allowLeagueAutoAdd() != null) {
            user.setAllowLeagueAutoAdd(request.allowLeagueAutoAdd());
        }
        user.setOnboardingCompleted(true);
        if (user.hasLegacyPlayerRole() || user.getRole() == null || user.getRole().isBlank()) {
            user.setRole(AppUser.ROLE_USER);
        }

        AppUser saved = userRepository.save(user);
        evictUserDetailsCache(saved);
        return issueSession(saved, response);
    }

    public LoginResponse issueSession(AppUser user, HttpServletResponse response) {
        String oneTimeGivenName = !user.isOnboardingDone() ? user.getFirstName() : null;
        return issueSession(user, oneTimeGivenName, response);
    }

    public LoginResponse issueSession(AppUser user, String givenName, HttpServletResponse response) {
        String accessToken = jwtService.generateToken(user);
        String rawRefresh = createAndSaveRefreshToken(user.getId());
        setRefreshCookie(response, rawRefresh, Duration.ofMillis(refreshExpirationMs));

        return new LoginResponse(
                accessToken,
                user.getId(),
                user.getEmail(),
                user.getName(),
                givenName,
                user.getEffectiveRole(),
                user.getEffectivePlan(),
                user.isOnboardingDone(),
                user.getWatchedLeagueIdsSafe(),
                user.getAvatarUrl(),
                user.isAllowLeagueAutoAdd(),
                jwtService.getExpirationSeconds()
        );
    }

    private AppUser linkAndSyncExistingUser(
            AppUser existing,
            GoogleTokenVerifierService.GoogleUserInfo googleUser,
            boolean shouldBeAdmin
    ) {
        boolean changed = false;

        if (existing.getGoogleSub() == null || existing.getGoogleSub().isBlank()) {
            existing.setGoogleSub(googleUser.sub());
            changed = true;
        }
        if (existing.getAuthProvider() == null || existing.getAuthProvider().isBlank()) {
            existing.setAuthProvider("GOOGLE");
            changed = true;
        }
        if (googleUser.givenName() != null && !googleUser.givenName().isBlank()
                && !googleUser.givenName().equals(existing.getFirstName())) {
            existing.setFirstName(googleUser.givenName());
            changed = true;
        }
        if ((existing.getAvatarUrl() == null || existing.getAvatarUrl().isBlank())
                && googleUser.pictureUrl() != null && !googleUser.pictureUrl().isBlank()) {
            existing.setAvatarUrl(googleUser.pictureUrl());
            changed = true;
        }
        if (shouldBeAdmin && !AppUser.ROLE_ADMIN.equals(existing.getRole())) {
            existing.setRole(AppUser.ROLE_ADMIN);
            changed = true;
        } else if (!shouldBeAdmin && (existing.getRole() == null || existing.getRole().isBlank() || existing.hasLegacyPlayerRole())) {
            if (existing.hasLegacyPlayerRole() && existing.getOnboardingCompleted() == null) {
                existing.setOnboardingCompleted(true);
            }
            existing.setRole(AppUser.ROLE_USER);
            changed = true;
        }

        if (changed) {
            return userRepository.save(existing);
        }
        return existing;
    }

    private AppUser createGoogleUser(GoogleTokenVerifierService.GoogleUserInfo googleUser, boolean shouldBeAdmin) {
        String tempTechnicalName = generateTechnicalName();
        AppUser user = AppUser.builder()
                .email(googleUser.email())
                .name(tempTechnicalName)
                .firstName(googleUser.givenName())
                .role(shouldBeAdmin ? AppUser.ROLE_ADMIN : AppUser.ROLE_USER)
                .plan(shouldBeAdmin ? AppUser.PLAN_PRO : AppUser.PLAN_FREE)
                .onboardingCompleted(shouldBeAdmin)
                .allowLeagueAutoAdd(true)
                .authProvider("GOOGLE")
                .googleSub(googleUser.sub())
                .avatarUrl(googleUser.pictureUrl())
                .build();

        log.info(">>> Registered new Google user: {} ({})", user.getEmail(), user.getRole());
        return userRepository.save(user);
    }

    private String generateTechnicalName() {
        byte[] bytes = new byte[4];
        secureRandom.nextBytes(bytes);
        String code = HexFormat.of().formatHex(bytes);
        return aliasPolicyService.resolveUniqueAlias("Gracz#" + code, null);
    }

    private boolean isPredefinedAdmin(String email) {
        Set<String> admins = Arrays.stream((adminEmails + "," + adminEmail).split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .map(String::toLowerCase)
                .collect(Collectors.toSet());
        return admins.contains(email.trim().toLowerCase());
    }

    private String createAndSaveRefreshToken(String userId) {
        byte[] bytes = new byte[48];
        secureRandom.nextBytes(bytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

        Instant now = Instant.now();
        RefreshToken entity = RefreshToken.builder()
                .tokenHash(hashToken(rawToken))
                .userId(userId)
                .createdAt(now)
                .expiresAt(now.plusMillis(refreshExpirationMs))
                .revoked(false)
                .build();
        refreshTokenRepository.save(entity);
        return rawToken;
    }

    private void setRefreshCookie(HttpServletResponse response, String value, Duration maxAge) {
        String sameSitePolicy = cookieSecure ? "None" : "Lax";
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from(REFRESH_COOKIE_NAME, value)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite(sameSitePolicy)
                .path("/api/auth")
                .maxAge(maxAge);

        if (cookieDomain != null && !cookieDomain.isBlank()) {
            builder.domain(cookieDomain.trim());
        }

        response.addHeader(HttpHeaders.SET_COOKIE, builder.build().toString());
    }

    public void clearRefreshCookie(HttpServletResponse response) {
        setRefreshCookie(response, "", Duration.ZERO);
    }

    public void evictUserCache(AppUser user) {
        evictUserDetailsCache(user);
    }

    private String hashToken(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private void evictUserDetailsCache(AppUser user) {
        Cache cache = cacheManager.getCache("userDetailsCache");
        if (cache != null) {
            if (user.getEmail() != null) cache.evict(user.getEmail());
            if (user.getName() != null) cache.evict(user.getName());
        }
    }
}