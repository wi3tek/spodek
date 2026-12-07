package pl.backend.spodek.service;

import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.CacheManager;
import org.springframework.security.authentication.AuthenticationManager;
import pl.backend.spodek.dto.OnboardingRequest;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.repository.RefreshTokenRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.config.JwtService;
import pl.backend.spodek.security.GoogleTokenVerifierService;
import pl.backend.spodek.security.LeagueAccessService;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceOnboardingTest {

    @Mock private AuthenticationManager authenticationManager;
    @Mock private JwtService jwtService;
    @Mock private UserRepository userRepository;
    @Mock private RefreshTokenRepository refreshTokenRepository;
    @Mock private GoogleTokenVerifierService googleTokenVerifierService;
    @Mock private CacheManager cacheManager;
    @Mock private AliasPolicyService aliasPolicyService;
    @Mock private LeagueAccessService leagueAccessService;
    @Mock private HttpServletResponse response;

    @InjectMocks private AuthService authService;

    @Test
    @DisplayName("completeOnboarding z playedBefore=true ustawia tylko flagę i zachowuje ROLE_USER, bez wątku/aliasu")
    void playedBeforeIsIgnored() {
        AppUser user = new AppUser();
        user.setId("u1");
        user.setEmail("a@b.pl");
        user.setName("Tomek");
        when(leagueAccessService.getCurrentUser()).thenReturn(user);
        lenient().when(userRepository.save(any(AppUser.class))).thenAnswer(i -> i.getArgument(0));
        lenient().when(jwtService.generateToken(any())).thenReturn("jwt");

        authService.completeOnboarding(new OnboardingRequest(true, "Stary", "opis"), response);

        assertTrue(user.isOnboardingDone());
        assertEquals(AppUser.ROLE_USER, user.getEffectiveRole());
        verify(userRepository).save(user);
        verifyNoInteractions(aliasPolicyService);
    }
}
