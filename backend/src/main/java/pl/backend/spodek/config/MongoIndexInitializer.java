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
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.RefreshToken;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.SupportThread;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.List;

@Slf4j
@Component
@Order(1)
@RequiredArgsConstructor
public class MongoIndexInitializer implements CommandLineRunner {

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int SHARE_CODE_LENGTH = 8;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final MongoTemplate mongoTemplate;
    private final LeagueRepository leagueRepository;
    private final MatchRepository matchRepository;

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
    }

    private void backfillLeaguesMetadata() {
        List<League> leagues = leagueRepository.findAll();
        for (League league : leagues) {
            boolean changed = false;
            if (league.getShareCode() == null || league.getShareCode().isBlank()) {
                league.setShareCode(generateUniqueShareCode());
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

    private String generateUniqueShareCode() {
        String code;
        do {
            StringBuilder sb = new StringBuilder(SHARE_CODE_LENGTH);
            for (int i = 0; i < SHARE_CODE_LENGTH; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            code = sb.toString();
        } while (leagueRepository.existsByShareCodeIgnoreCase(code));
        return code;
    }

    private void migratePlayerIndexes() {
        try {
            List<IndexInfo> existingIndexes = mongoTemplate.indexOps(Player.class).getIndexInfo();
            for (IndexInfo idx : existingIndexes) {
                if ("alias_1".equals(idx.getName()) || (idx.isUnique() && idx.isIndexForFields(List.of("alias")) && idx.getIndexFields().size() == 1)) {
                    mongoTemplate.indexOps(Player.class).dropIndex(idx.getName());
                    log.info(">>> Dropped legacy global Player index: {}", idx.getName());
                }
            }
        } catch (Exception ex) {
            log.warn(">>> Pominięto czyszczenie starego indeksu Player.alias: {}", ex.getMessage());
        }

        ensureCompoundIndex(
                Player.class,
                "player_league_alias_idx",
                new Index()
                        .named("player_league_alias_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("alias", Sort.Direction.ASC)
                        .unique()
        );

        ensureCompoundIndex(
                Player.class,
                "player_league_user_idx",
                new Index()
                        .named("player_league_user_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("userId", Sort.Direction.ASC)
                        .unique()
                        .partial(PartialIndexFilter.of(Criteria.where("userId").type(2)))
        );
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