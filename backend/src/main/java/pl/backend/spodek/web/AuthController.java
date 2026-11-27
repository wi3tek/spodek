package pl.backend.spodek.web;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.AuthConfigResponse;
import pl.backend.spodek.dto.GoogleLoginRequest;
import pl.backend.spodek.dto.LoginRequest;
import pl.backend.spodek.dto.LoginResponse;
import pl.backend.spodek.dto.OnboardingRequest;
import pl.backend.spodek.service.AuthService;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;

    @GetMapping("/config")
    public AuthConfigResponse getAuthConfig() {
        return authService.getAuthConfig();
    }

    @PostMapping("/google")
    public LoginResponse loginWithGoogle(
            @Valid @RequestBody GoogleLoginRequest request,
            HttpServletResponse response
    ) {
        return authService.authenticateWithGoogle(request.idToken(), response);
    }

    @PostMapping("/login")
    public LoginResponse login(
            @Valid @RequestBody LoginRequest request,
            HttpServletResponse response
    ) {
        return authService.authenticateLocal(request, response);
    }

    @PostMapping("/refresh")
    public LoginResponse refreshToken(
            @CookieValue(name = AuthService.REFRESH_COOKIE_NAME, required = false) String refreshToken,
            HttpServletResponse response
    ) {
        return authService.refreshSession(refreshToken, response);
    }

    @PostMapping("/onboarding")
    public LoginResponse completeOnboarding(
            @RequestBody OnboardingRequest request,
            HttpServletResponse response
    ) {
        return authService.completeOnboarding(request, response);
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = AuthService.REFRESH_COOKIE_NAME, required = false) String refreshToken,
            HttpServletResponse response
    ) {
        authService.logout(refreshToken, response);
        return ResponseEntity.noContent().build();
    }
}
