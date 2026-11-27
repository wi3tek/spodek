package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.repository.UserRepository;

import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.Set;

@Component
@RequiredArgsConstructor
@Slf4j
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.admin.email:}")
    private String adminEmail;

    @Value("${app.admin.emails:}")
    private String adminEmails;

    @Value("${app.admin.password:}")
    private String adminPassword;

    @Value("${app.admin.name:admin}")
    private String adminName;

    @Override
    public void run(String... args) {
        Set<String> targetEmails = new LinkedHashSet<>();
        if (adminEmails != null && !adminEmails.isBlank()) {
            Arrays.stream(adminEmails.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .forEach(targetEmails::add);
        }
        if (adminEmail != null && !adminEmail.isBlank()) {
            targetEmails.add(adminEmail.trim());
        }

        int index = 0;
        for (String email : targetEmails) {
            String fallbackName = index == 0 ? adminName : email.substring(0, email.indexOf('@') > 0 ? email.indexOf('@') : email.length());
            ensureAdminUser(email, fallbackName);
            index++;
        }
    }

    private void ensureAdminUser(String email, String preferredName) {
        var existingByEmail = userRepository.findByEmailIgnoreCase(email);
        if (existingByEmail.isPresent()) {
            AppUser existing = existingByEmail.get();
            if (!"ROLE_ADMIN".equals(existing.getRole())) {
                existing.setRole("ROLE_ADMIN");
                userRepository.save(existing);
                log.info(">>> Promoted existing user {} to ROLE_ADMIN", email);
            }
            return;
        }

        if (userRepository.findByEmailOrName(email, preferredName).isPresent()) {
            preferredName = email;
        }

        String rawPassword = (adminPassword != null && !adminPassword.isBlank())
                ? adminPassword
                : generateRandomPassword();

        AppUser admin = new AppUser();
        admin.setEmail(email);
        admin.setName(preferredName);
        admin.setPassword(passwordEncoder.encode(rawPassword));
        admin.setRole("ROLE_ADMIN");

        userRepository.save(admin);
        log.info(">>> Predefined admin ensured: {}", email);
    }

    private String generateRandomPassword() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getEncoder().encodeToString(bytes);
    }
}
