package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.AppUserContext;

import java.util.List;

@Configuration
@RequiredArgsConstructor
public class ApplicationConfig {

    private final UserRepository userRepository;
    private final CacheManager cacheManager;

    @Bean
    public UserDetailsService userDetailsService() {
        return identifier -> {
            Cache cache = cacheManager.getCache("userDetailsCache");
            if (cache != null) {
                AppUserContext cached = cache.get(identifier, AppUserContext.class);
                if (cached != null) {
                    return cached;
                }
            }

            var user = userRepository.findByEmailOrName(identifier, identifier)
                    .orElseThrow(() -> new UsernameNotFoundException("User not found: " + identifier));

            AppUserContext context = new AppUserContext(
                    user.getId(),
                    user.getEmail(),
                    user.getName(),
                    user.getPassword() != null ? user.getPassword() : "",
                    List.of(new SimpleGrantedAuthority(user.getRole() != null ? user.getRole() : "ROLE_USER"))
            );

            if (cache != null) {
                cache.put(identifier, context);
            }
            return context;
        };
    }

    @Bean
    public AuthenticationProvider authenticationProvider() {
        DaoAuthenticationProvider authProvider = new DaoAuthenticationProvider(userDetailsService());
        authProvider.setPasswordEncoder(passwordEncoder());
        return authProvider;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) {
        return config.getAuthenticationManager();
    }
}
