package pl.backend.spodek.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class GoogleTokenVerifierService {

    private static final String GOOGLE_JWKS_URI = "https://www.googleapis.com/oauth2/v3/certs";

    @Value("${app.auth.google-client-id:}")
    private String googleClientId;

    private volatile JwtDecoder jwtDecoder;

    public GoogleUserInfo verify(String idToken) {
        if (googleClientId == null || googleClientId.isBlank()) {
            throw new IllegalStateException("GOOGLE_CLIENT_ID nie jest skonfigurowany na serwerze.");
        }

        try {
            Jwt jwt = getDecoder().decode(idToken);

            String issuer = jwt.getIssuer() != null ? jwt.getIssuer().toString() : "";
            if (!"https://accounts.google.com".equals(issuer) && !"accounts.google.com".equals(issuer)) {
                throw new IllegalArgumentException("Nieprawidłowy wydawca tokena Google.");
            }

            List<String> audiences = jwt.getAudience();
            if (audiences == null || !audiences.contains(googleClientId)) {
                throw new IllegalArgumentException("Token Google nie jest przeznaczony dla tej aplikacji.");
            }

            Boolean emailVerified = jwt.getClaim("email_verified");
            if (!Boolean.TRUE.equals(emailVerified)) {
                throw new IllegalArgumentException("Adres e-mail w Google nie jest zweryfikowany.");
            }

            String sub = jwt.getSubject();
            String email = jwt.getClaimAsString("email");
            String givenName = jwt.getClaimAsString("given_name");
            String picture = jwt.getClaimAsString("picture");

            if (sub == null || sub.isBlank() || email == null || email.isBlank()) {
                throw new IllegalArgumentException("Brak wymaganych danych użytkownika w tokenie Google.");
            }

            String normalizedEmail = email.trim().toLowerCase();
            String safeGivenName = (givenName != null && !givenName.isBlank())
                    ? givenName.trim()
                    : normalizedEmail.substring(0, normalizedEmail.indexOf('@') > 0 ? normalizedEmail.indexOf('@') : normalizedEmail.length());

            return new GoogleUserInfo(sub, normalizedEmail, safeGivenName, picture);
        } catch (JwtException ex) {
            throw new IllegalArgumentException("Nieprawidłowy lub wygasły token Google.");
        }
    }

    private JwtDecoder getDecoder() {
        JwtDecoder decoder = this.jwtDecoder;
        if (decoder == null) {
            synchronized (this) {
                decoder = this.jwtDecoder;
                if (decoder == null) {
                    decoder = NimbusJwtDecoder.withJwkSetUri(GOOGLE_JWKS_URI).build();
                    this.jwtDecoder = decoder;
                }
            }
        }
        return decoder;
    }

    public record GoogleUserInfo(String sub, String email, String givenName, String pictureUrl) {}
}
