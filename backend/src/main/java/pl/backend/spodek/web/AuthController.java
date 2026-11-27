package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.config.JwtService;
import pl.backend.spodek.dto.LoginRequest;
import pl.backend.spodek.dto.LoginResponse;
import pl.backend.spodek.repository.UserRepository;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserRepository userRepository;

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.getLogin(), request.getPassword())
        );

        var user = userRepository.findByEmailOrName(request.getLogin(), request.getLogin())
                .orElseThrow(() -> new IllegalArgumentException("Użytkownik nie istnieje"));

        String token = jwtService.generateToken(user);
        return new LoginResponse(token, user.getName(), jwtService.getExpirationSeconds());
    }

    @PostMapping("/refresh")
    public LoginResponse refreshToken(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof UserDetails userDetails)) {
            throw new IllegalArgumentException("Brak aktywnej sesji do odświeżenia");
        }

        String newToken = jwtService.generateToken(userDetails);
        return new LoginResponse(newToken, userDetails.getUsername(), jwtService.getExpirationSeconds());
    }
}
