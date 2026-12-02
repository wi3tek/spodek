package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.data.mongodb.core.index.IndexInfo;
import org.springframework.data.mongodb.core.index.PartialIndexFilter;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.stereotype.Component;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeagueTeamAlias;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.RefreshToken;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.SupportThread;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.service.LeagueService;

import java.time.Duration;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

@Slf4j
@Component
@Order(1)
@RequiredArgsConstructor
public class MongoIndexInitializer implements CommandLineRunner {

    private static final int MAX_ALIAS_LENGTH = 40;

    private final MongoTemplate mongoTemplate;
    private final LeagueRepository leagueRepository;
    private final MatchRepository matchRepository;
    private final PlayerRepository playerRepository;
    private final UserRepository userRepository;
    private final LeagueService leagueService;

    @Override
    public void run(String... args) {
        ensureIndex(Season.class, "liveCode", new Index().on("liveCode", Sort.Direction.ASC).unique().sparse());
        ensureIndex(League.class, "shareCode", new Index().on("shareCode", Sort.Direction.ASC).unique().sparse());
        ensureIndex(AppUser.class, "googleSub", new Index().on("googleSub", Sort.Direction.ASC).unique().sparse());
        ensureIndex(RefreshToken.class, "tokenHash", new Index().on("tokenHash", Sort.Direction.ASC).unique());
        ensureIndex(RefreshToken.class, "userId", new Index().on("userId", Sort.Direction.ASC));
        ensureIndex(RefreshToken.class, "expiresAt", new Index().on("expiresAt", Sort.Direction.ASC).expire(Duration.ZERO));

        migratePlayerIndexes();
        backfillLeaguesMetadata();

        ensureIndex(SupportThread.class, "userId", new Index().on("userId", Sort.Direction.ASC));
        ensureIndex(SupportThread.class, "status", new Index().on("status", Sort.Direction.ASC));
        ensureIndex(Friendship.class, "pairKey", new Index().named("friendship_pair_key_idx").on("pairKey", Sort.Direction.ASC).unique());
        ensureIndex(Friendship.class, "requesterId", new Index().on("requesterId", Sort.Direction.ASC));
        ensureIndex(Friendship.class, "recipientId", new Index().on("recipientId", Sort.Direction.ASC));
        ensureCompoundIndex(
                AppNotification.class,
                "notifications_user_created_idx",
                new Index()
                        .named("notifications_user_created_idx")
                        .on("userId", Sort.Direction.ASC)
                        .on("createdAt", Sort.Direction.DESC)
        );
        ensureCompoundIndex(
                LeagueTeamAlias.class,
                "league_team_alias_idx",
                new Index()
                        .named("league_team_alias_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("teamId", Sort.Direction.ASC)
                        .unique()
        );
    }

    private void backfillLeaguesMetadata() {
        List<League> leagues = leagueRepository.findAll();
        for (League league : leagues) {
            boolean changed = false;
            if (league.getShareCode() == null || league.getShareCode().isBlank()) {
                league.setShareCode(leagueService.generateUniqueShareCode());
                changed = true;
            }
            if (league.getLastMatchAt() == null) {
                var latestMatch = matchRepository.findFirstByLeagueIdOrderByCreatedAtDesc(league.getId());
                if (latestMatch.isPresent() && latestMatch.get().getCreatedAt() != null) {
                    league.setLastMatchAt(latestMatch.get().getCreatedAt());
                    changed = true;
                }
            }
            if (changed) {
                leagueRepository.save(league);
                log.info(">>> Backfilled shareCode/lastMatchAt for league: {} ({})", league.getName(), league.getId());
            }
        }
    }

    private void migratePlayerIndexes() {
        try {
            List<IndexInfo> existingIndexes = mongoTemplate.indexOps(Player.class).getIndexInfo();
            for (IndexInfo idx : existingIndexes) {
                String name = idx.getName();
                if ("alias_1".equals(name)
                        || "aliasNormalized".equals(name)
                        || "player_league_alias_idx".equals(name)
                        || "player_league_user_idx".equals(name)
                        || (idx.isUnique() && idx.isIndexForFields(List.of("alias")) && idx.getIndexFields().size() == 1)) {
                    mongoTemplate.indexOps(Player.class).dropIndex(name);
                    log.info(">>> Dropped legacy Player index: {}", name);
                }
            }
        } catch (Exception ex) {
            log.warn(">>> Pominięto czyszczenie starych indeksów Player: {}", ex.getMessage());
        }

        migratePlayersToFreeAgents();

        ensureIndex(
                Player.class,
                "aliasNormalized",
                new Index()
                        .named("player_alias_normalized_idx")
                        .on("aliasNormalized", Sort.Direction.ASC)
                        .unique()
        );
    }

    private void migratePlayersToFreeAgents() {
        List<Player> allPlayers = playerRepository.findAll();
        if (allPlayers.isEmpty()) {
            return;
        }

        Comparator<Player> stabilityOrder = Comparator
                .comparing((Player p) -> p.getUserId() == null || p.getUserId().isBlank())
                .thenComparing(p -> p.getLeagueId() != null && !p.getLeagueId().isBlank())
                .thenComparing(Player::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(Player::getId, Comparator.nullsLast(Comparator.naturalOrder()));

        allPlayers.sort(stabilityOrder);

        Set<String> usedNormalizedAliases = new HashSet<>();
        int updatedCount = 0;

        for (Player player : allPlayers) {
            boolean changed = false;

            // Zachowaj widoczność ligi dla kont powiązanych przed wyczyszczeniem legacy leagueId
            if (player.getLeagueId() != null && !player.getLeagueId().isBlank()) {
                String legacyLeagueId = player.getLeagueId().trim();
                if (player.getUserId() != null && !player.getUserId().isBlank()) {
                    userRepository.findById(player.getUserId()).ifPresent(user -> {
                        if (user.getWatchedLeagueIdsSafe().add(legacyLeagueId)) {
                            userRepository.save(user);
                        }
                    });
                }
                player.setLeagueId(null);
                changed = true;
            }

            String baseAlias = player.getAlias() != null && !player.getAlias().isBlank()
                    ? player.getAlias().trim()
                    : (player.getName() != null && !player.getName().isBlank() ? player.getName().trim() : "Gracz");
            if (baseAlias.length() > MAX_ALIAS_LENGTH) {
                baseAlias = baseAlias.substring(0, MAX_ALIAS_LENGTH).trim();
            }

            String resolvedAlias = resolveUniqueAlias(baseAlias, usedNormalizedAliases);
            String resolvedNormalized = resolvedAlias.toLowerCase(Locale.ROOT);
            usedNormalizedAliases.add(resolvedNormalized);

            if (!Objects.equals(resolvedAlias, player.getAlias())) {
                log.info(">>> Deduplikacja aliasu gracza ({}): '{}' -> '{}'", player.getId(), player.getAlias(), resolvedAlias);
                player.setAlias(resolvedAlias);
                changed = true;
            }
            if (!Objects.equals(resolvedNormalized, player.getAliasNormalized())) {
                player.setAliasNormalized(resolvedNormalized);
                changed = true;
            }

            if (changed) {
                playerRepository.save(player);
                updatedCount++;
            }
        }

        if (updatedCount > 0) {
            log.info(">>> Zmigrowano {} graczy do globalnego modelu wolnego strzelca.", updatedCount);
        }
    }

    private String resolveUniqueAlias(String baseAlias, Set<String> usedNormalizedAliases) {
        if (!usedNormalizedAliases.contains(baseAlias.toLowerCase(Locale.ROOT))) {
            return baseAlias;
        }
        int suffixNumber = 2;
        while (true) {
            String suffix = String.valueOf(suffixNumber);
            int maxBaseLength = Math.max(1, MAX_ALIAS_LENGTH - suffix.length());
            String trimmedBase = baseAlias.length() > maxBaseLength ? baseAlias.substring(0, maxBaseLength).trim() : baseAlias;
            String candidate = trimmedBase + suffix;
            if (!usedNormalizedAliases.contains(candidate.toLowerCase(Locale.ROOT))) {
                return candidate;
            }
            suffixNumber++;
        }
    }

    private void ensureIndex(Class<?> entityClass, String fieldName, Index index) {
        try {
            List<IndexInfo> existingIndexes = mongoTemplate.indexOps(entityClass).getIndexInfo();
            boolean exists = existingIndexes.stream()
                    .anyMatch(idx -> idx.isIndexForFields(List.of(fieldName)));
            if (!exists) {
                mongoTemplate.indexOps(entityClass).createIndex(index);
                log.info(">>> Created index on {}.{}", entityClass.getSimpleName(), fieldName);
            }
        } catch (Exception ex) {
            log.warn(">>> Pominięto tworzenie indeksu {}.{}: {}", entityClass.getSimpleName(), fieldName, ex.getMessage());
        }
    }

    private void ensureCompoundIndex(Class<?> entityClass, String indexName, Index index) {
        try {
            List<IndexInfo> existingIndexes = mongoTemplate.indexOps(entityClass).getIndexInfo();
            boolean exists = existingIndexes.stream()
                    .anyMatch(idx -> indexName.equals(idx.getName()));
            if (!exists) {
                mongoTemplate.indexOps(entityClass).createIndex(index);
                log.info(">>> Created compound index {} on {}", indexName, entityClass.getSimpleName());
            }
        } catch (Exception ex) {
            log.warn(">>> Pominięto tworzenie indeksu złożonego {} na {}: {}", indexName, entityClass.getSimpleName(), ex.getMessage());
        }
    }
}