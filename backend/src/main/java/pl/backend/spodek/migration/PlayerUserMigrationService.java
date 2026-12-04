package pl.backend.spodek.migration;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Migracja danych User 1:1 Player (kroki K0-K3). Każdy krok jest idempotentny (filtr "jeszcze nie zrobione"),
 * nie dotyka kolekcji matches / player_rating_history. W trybie dry-run niczego nie zapisuje,
 * a raport liczy stan projektowany (po hipotetycznym wykonaniu kroków).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PlayerUserMigrationService {

    public record Report(
            boolean dryRun,
            int normalizedUserIds,
            int normalizedAliases,
            int usersWithMultiplePlayers,
            int demotedPlayers,
            int backfilledManagers,
            List<String> guestsWithoutManager,
            int duplicateAliasGroups
    ) {
        public boolean indexesSafe() {
            return duplicateAliasGroups == 0;
        }
    }

    private final PlayerRepository playerRepository;
    private final MatchRepository matchRepository;
    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;

    public Report run(boolean dryRun) {
        List<Player> players = new ArrayList<>(playerRepository.findAll());

        int normalizedUserIds = normalizeUserIds(players, dryRun);
        int normalizedAliases = normalizeAliases(players, dryRun);

        int[] demotion = demoteExcessPlayers(players, dryRun);
        List<String> unresolved = new ArrayList<>();
        int backfilled = backfillManagers(players, dryRun, unresolved);
        int duplicateGroups = countDuplicateAliasGroups(players);

        Report report = new Report(dryRun, normalizedUserIds, normalizedAliases, demotion[0], demotion[1],
                backfilled, unresolved, duplicateGroups);
        log.info(">>> [player-user] K0-K3 {}: {}", dryRun ? "DRY-RUN" : "WYKONANO", report);
        if (!unresolved.isEmpty()) {
            log.warn(">>> [player-user] Goście bez możliwego opiekuna (zarządza owner ligi/ADMIN): {}", unresolved);
        }
        if (duplicateGroups > 0) {
            log.error(">>> [player-user] K3: {} grup zduplikowanych aliasów wśród podpiętych graczy - wymiana indeksów zostanie pominięta", duplicateGroups);
        }
        return report;
    }

    // K0a
    private int normalizeUserIds(List<Player> players, boolean dryRun) {
        int count = 0;
        for (Player p : players) {
            if (p.getUserId() != null && p.getUserId().isBlank()) {
                p.setUserId(null);
                save(p, dryRun);
                count++;
            }
        }
        return count;
    }

    // K0b
    private int normalizeAliases(List<Player> players, boolean dryRun) {
        int count = 0;
        for (Player p : players) {
            if (p.getAlias() == null) {
                continue;
            }
            String expected = Player.normalizeAlias(p.getAlias());
            if (p.getAliasNormalized() == null || p.getAliasNormalized().isBlank()) {
                p.setAliasNormalized(expected);
                save(p, dryRun);
                count++;
            }
        }
        return count;
    }

    // K1: zwraca {liczba userów z n>1, liczba zdemotowanych graczy}
    private int[] demoteExcessPlayers(List<Player> players, boolean dryRun) {
        Map<String, List<Player>> byUser = new LinkedHashMap<>();
        for (Player p : players) {
            if (p.getUserId() != null) {
                byUser.computeIfAbsent(p.getUserId(), k -> new ArrayList<>()).add(p);
            }
        }

        int groups = 0;
        int demoted = 0;
        for (Map.Entry<String, List<Player>> entry : byUser.entrySet()) {
            List<Player> group = entry.getValue();
            if (group.size() < 2) {
                continue;
            }
            groups++;
            String userId = entry.getKey();
            String userNameNormalized = userRepository.findById(userId)
                    .map(AppUser::getName)
                    .map(Player::normalizeAlias)
                    .orElse(null);

            Map<String, Long> matchCounts = new HashMap<>();
            for (Player p : group) {
                matchCounts.put(p.getId(), matchRepository.countByPlayerInvolvement(p.getId()));
            }

            Comparator<Player> mainFirst = Comparator
                    .comparing((Player p) -> matchCounts.getOrDefault(p.getId(), 0L)).reversed()
                    .thenComparing(p -> !(userNameNormalized != null && userNameNormalized.equals(p.getAliasNormalized())))
                    .thenComparing(Player::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                    .thenComparing(Player::getId, Comparator.nullsLast(Comparator.naturalOrder()));

            List<Player> sorted = new ArrayList<>(group);
            sorted.sort(mainFirst);
            log.info(">>> [player-user] K1 user {}: główny profil {} ('{}'), demotacja {} pozostałych",
                    userId, sorted.get(0).getId(), sorted.get(0).getAlias(), sorted.size() - 1);

            for (Player excess : sorted.subList(1, sorted.size())) {
                excess.setPreviousUserId(userId);
                excess.setUserId(null);
                excess.setManagedByUserId(userId);
                save(excess, dryRun);
                demoted++;
            }
        }
        return new int[]{groups, demoted};
    }

    // K2
    private int backfillManagers(List<Player> players, boolean dryRun, List<String> unresolved) {
        int count = 0;
        for (Player guest : players) {
            if (guest.getUserId() != null || guest.getManagedByUserId() != null) {
                continue;
            }
            Optional<String> manager = resolveManager(guest);
            if (manager.isPresent()) {
                guest.setManagedByUserId(manager.get());
                save(guest, dryRun);
                count++;
            } else {
                unresolved.add(guest.getId());
            }
        }
        return count;
    }

    private Optional<String> resolveManager(Player guest) {
        String createdBy = guest.getCreatedBy();
        if (createdBy != null && ObjectId.isValid(createdBy) && userRepository.existsById(createdBy)) {
            return Optional.of(createdBy);
        }
        if (guest.getId() == null) {
            return Optional.empty();
        }
        return matchRepository.findByPlayerInvolvement(guest.getId()).stream()
                .map(Match::getLeagueId)
                .filter(id -> id != null && !id.isBlank())
                .collect(java.util.stream.Collectors.groupingBy(id -> id, java.util.stream.Collectors.counting()))
                .entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .map(e -> leagueRepository.findById(e.getKey()).map(League::getOwnerId).orElse(null))
                .filter(ownerId -> ownerId != null && !ownerId.isBlank())
                .findFirst();
    }

    // K3
    private int countDuplicateAliasGroups(List<Player> players) {
        Map<String, Integer> counts = new HashMap<>();
        for (Player p : players) {
            if (p.getUserId() != null && p.getAliasNormalized() != null) {
                counts.merge(p.getAliasNormalized(), 1, Integer::sum);
            }
        }
        return (int) counts.values().stream().filter(n -> n > 1).count();
    }

    private void save(Player player, boolean dryRun) {
        if (!dryRun) {
            playerRepository.save(player);
        }
    }
}
