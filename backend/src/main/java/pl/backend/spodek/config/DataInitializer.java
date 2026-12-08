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
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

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

    @Value("${app.dev.test-user.enabled:false}")
    private boolean testUserEnabled;

    @Override
    public void run(String... args) {
        if (testUserEnabled) {
            ensureTestUser();
        }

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

        reconcileRolesAndDemoteFormerAdmins(targetEmails);
    }

    private void reconcileRolesAndDemoteFormerAdmins(Set<String> targetEmails) {
        Set<String> targetEmailsLower = targetEmails.stream()
                .map(String::toLowerCase)
                .collect(Collectors.toSet());

        List<AppUser> allUsers = userRepository.findAll();
        long adminCount = allUsers.stream()
                .filter(u -> AppUser.ROLE_ADMIN.equals(u.getEffectiveRole()))
                .count();

        for (AppUser user : allUsers) {
            boolean changed = false;

            if (user.hasLegacyPlayerRole()) {
                user.setRole(AppUser.ROLE_USER);
                if (user.getOnboardingCompleted() == null) {
                    user.setOnboardingCompleted(true);
                }
                changed = true;
            }

            if (AppUser.ROLE_ADMIN.equals(user.getEffectiveRole()) && !targetEmailsLower.isEmpty()) {
                String emailLower = user.getEmail() != null ? user.getEmail().trim().toLowerCase() : "";
                if (!targetEmailsLower.contains(emailLower)) {
                    if (adminCount > 1) {
                        user.setRole(AppUser.ROLE_USER);
                        user.setPlan(AppUser.PLAN_PRO);
                        user.setOnboardingCompleted(true);
                        adminCount--;
                        changed = true;
                        log.info(">>> Degraded former admin {} to ROLE_USER + PLAN_PRO (preserving player & leagues)", user.getEmail());
                    } else {
                        log.warn(">>> Skipping demotion of {} — no other ROLE_ADMIN account exists", user.getEmail());
                    }
                }
            }

            if (changed) {
                userRepository.save(user);
            }
        }
    }

    private void ensureAdminUser(String email, String preferredName) {
        var existingByEmail = userRepository.findByEmailIgnoreCase(email);
        if (existingByEmail.isPresent()) {
            AppUser existing = existingByEmail.get();
            boolean changed = false;
            if (!AppUser.ROLE_ADMIN.equals(existing.getRole())) {
                existing.setRole(AppUser.ROLE_ADMIN);
                changed = true;
                log.info(">>> Promoted existing user {} to ROLE_ADMIN", email);
            }
            if (!existing.isOnboardingDone()) {
                existing.setOnboardingCompleted(true);
                changed = true;
            }
            if (changed) {
                userRepository.save(existing);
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
        admin.setRole(AppUser.ROLE_ADMIN);
        admin.setOnboardingCompleted(true);

        userRepository.save(admin);
        log.info(">>> Predefined admin ensured: {}", email);
    }

    private void ensureTestUser() {
        String email = "test@spodek.local";
        if (userRepository.findByEmailIgnoreCase(email).isPresent()) {
            return;
        }

        String name = userRepository.findByEmailOrName(email, "test").isPresent() ? email : "test";

        AppUser testUser = AppUser.builder()
                .email(email)
                .name(name)
                .password(passwordEncoder.encode("test123"))
                .role(AppUser.ROLE_USER)
                .plan(AppUser.PLAN_PRO)
                .onboardingCompleted(true)
                .authProvider("LOCAL")
                .build();

        userRepository.save(testUser);
        log.info(">>> Dev test user ensured: {} (PRO)", email);
    }

    private String generateRandomPassword() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getEncoder().encodeToString(bytes);
    }
}
