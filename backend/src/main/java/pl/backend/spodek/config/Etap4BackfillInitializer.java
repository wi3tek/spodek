package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.UserRepository;

import java.util.List;

@Slf4j
@Component
@Order(2)
@RequiredArgsConstructor
public class Etap4BackfillInitializer implements CommandLineRunner {

    private static final String PRIMARY_OWNER_EMAIL = "patrykwieteskapw@gmail.com";

    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;

    @Override
    public void run(String... args) {
        String primaryOwnerId = backfillUsers();
        backfillLeagues(primaryOwnerId);
    }

    private String backfillUsers() {
        String primaryOwnerId = null;
        List<AppUser> allUsers = userRepository.findAll();
        for (AppUser user : allUsers) {
            boolean changed = false;

            if (user.getEmail() != null && PRIMARY_OWNER_EMAIL.equalsIgnoreCase(user.getEmail().trim())) {
                primaryOwnerId = user.getId();
                if (!AppUser.ROLE_ADMIN.equals(user.getRole())) {
                    user.setRole(AppUser.ROLE_ADMIN);
                    changed = true;
                }
                if (!AppUser.PLAN_PRO.equals(user.getPlan())) {
                    user.setPlan(AppUser.PLAN_PRO);
                    changed = true;
                }
                if (!Boolean.TRUE.equals(user.getOnboardingCompleted())) {
                    user.setOnboardingCompleted(true);
                    changed = true;
                }
            } else {
                if (user.getPlan() == null || user.getPlan().isBlank()) {
                    user.setPlan(AppUser.PLAN_FREE);
                    changed = true;
                }
                if (user.getOnboardingCompleted() == null) {
                    user.setOnboardingCompleted(true);
                    changed = true;
                }
            }

            if (changed) {
                userRepository.save(user);
            }
        }
        return primaryOwnerId;
    }

    private void backfillLeagues(String primaryOwnerId) {
        List<League> leagues = leagueRepository.findAll();
        int updated = 0;
        for (League league : leagues) {
            boolean changed = false;
            if ((league.getOwnerId() == null || league.getOwnerId().isBlank()) && primaryOwnerId != null) {
                league.setOwnerId(primaryOwnerId);
                changed = true;
            }
            if (league.getVisibility() == null || league.getVisibility().isBlank()) {
                league.setVisibility(League.VISIBILITY_PRIVATE);
                changed = true;
            }
            if (changed) {
                leagueRepository.save(league);
                updated++;
            }
        }
        if (updated > 0) {
            log.info(">>> Backfill Etap 4: zaktualizowano {} istniejących lig (ownerId + PRIVATE)", updated);
        }
    }
}
