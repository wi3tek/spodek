package pl.backend.spodek.web;

import jakarta.servlet.http.HttpServletRequest;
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
import pl.backend.spodek.dto.UserProfileDtos;
import pl.backend.spodek.service.AccountService;
import pl.backend.spodek.service.AuthService;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final AccountService accountService;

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
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        authService.validateCsrfRequest(request);
        return authService.refreshSession(refreshToken, response);
    }

    @PostMapping("/onboarding")
    public LoginResponse completeOnboarding(
            @Valid @RequestBody OnboardingRequest request,
            HttpServletResponse response
    ) {
        return authService.completeOnboarding(request, response);
    }

    @PutMapping("/me")
    public LoginResponse updateMyProfile(
            @Valid @RequestBody UserProfileDtos.UpdateProfileRequest request,
            HttpServletResponse response
    ) {
        return accountService.updateMyProfile(request, response);
    }

    @GetMapping("/limits")
    public UserProfileDtos.AccountLimitsResponse getAccountLimits() {
        return accountService.getAccountLimits();
    }

    @GetMapping("/me/delete-preview")
    public UserProfileDtos.DeleteAccountPreviewResponse getDeletePreview() {
        return accountService.getDeletePreview();
    }

    @DeleteMapping("/me")
    public ResponseEntity<Void> deleteMyAccount(
            @RequestBody(required = false) UserProfileDtos.DeleteAccountRequest request,
            HttpServletResponse response
    ) {
        accountService.deleteMyAccount(request, response);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = AuthService.REFRESH_COOKIE_NAME, required = false) String refreshToken,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        authService.validateCsrfRequest(request);
        authService.logout(refreshToken, response);
        return ResponseEntity.noContent().build();
    }
}