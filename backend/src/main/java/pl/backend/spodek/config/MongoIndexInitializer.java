package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.BulkOperations;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.data.mongodb.core.index.IndexInfo;
import org.springframework.data.mongodb.core.index.PartialIndexFilter;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;
import pl.backend.spodek.model.*;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.service.LeagueService;
import pl.backend.spodek.service.TeamCountryCatalog;

import java.time.Duration;
import java.util.List;

@Slf4j
@Component
@Order(1)
@RequiredArgsConstructor
public class MongoIndexInitializer implements CommandLineRunner {

    private final MongoTemplate mongoTemplate;
    private final LeagueRepository leagueRepository;
    private final MatchRepository matchRepository;
    private final LeagueService leagueService;
    private final SeasonRepository seasonRepository;
    private final RatingHistoryService ratingHistoryService;


    @Override
    public void run(String... args) {
        ensureIndex(Season.class, "liveCode", new Index().on("liveCode", Sort.Direction.ASC).unique().sparse());
        ensureIndex(Season.class, "leagueId", new Index().on("leagueId", Sort.Direction.ASC));
        ensureIndex(Season.class, "editorUserIds", new Index().on("editorUserIds", Sort.Direction.ASC));

        ensureIndex(League.class, "shareCode", new Index().on("shareCode", Sort.Direction.ASC).unique().sparse());
        ensureIndex(League.class, "ownerId", new Index().on("ownerId", Sort.Direction.ASC));
        ensureIndex(League.class, "rosterPlayerIds", new Index().on("rosterPlayerIds", Sort.Direction.ASC));

        ensureIndex(AppUser.class, "googleSub", new Index().on("googleSub", Sort.Direction.ASC).unique().sparse());
        ensureIndex(AppUser.class, "email", new Index().on("email", Sort.Direction.ASC).unique());
        ensureIndex(AppUser.class, "name", new Index().on("name", Sort.Direction.ASC).unique());

        ensureIndex(PushSubscription.class, "userId", new Index().on("userId", Sort.Direction.ASC));
        ensureIndex(PushSubscription.class, "endpoint", new Index().on("endpoint", Sort.Direction.ASC).unique());

        ensureIndex(Team.class, "assetId", new Index().on("assetId", Sort.Direction.ASC).unique().sparse());

        ensureIndex(RefreshToken.class, "tokenHash", new Index().on("tokenHash", Sort.Direction.ASC).unique());
        ensureIndex(RefreshToken.class, "userId", new Index().on("userId", Sort.Direction.ASC));
        ensureIndex(RefreshToken.class, "expiresAt", new Index().on("expiresAt", Sort.Direction.ASC).expire(Duration.ZERO));

        migratePlayerIndexes();
        backfillLeaguesMetadata();
        backfillSeasonsCompetitionType();
        backfillSeasonsMatchFormat();
        boolean recalculatedByFormatMigration = backfillRatingHistoryMatchFormats();
        migrateToEloV2IfNeeded(recalculatedByFormatMigration);
        backfillTeamCountriesIfNeeded();
        migrateTeamClassificationAndCountriesV2IfNeeded();

        ensureIndex(SupportThread.class, "userId", new Index().on("userId", Sort.Direction.ASC));
        ensureIndex(SupportThread.class, "status", new Index().on("status", Sort.Direction.ASC));
        ensureIndex(SupportThread.class, "linkedPlayerId", new Index().on("linkedPlayerId", Sort.Direction.ASC));
        ensureIndex(Player.class, "previousManagedByUserId", new Index().on("previousManagedByUserId", Sort.Direction.ASC));

        ensureIndex(Match.class, "seasonId", new Index().on("seasonId", Sort.Direction.ASC));
        ensureCompoundIndex(
                Match.class,
                "match_season_created_idx",
                new Index()
                        .named("match_season_created_idx")
                        .on("seasonId", Sort.Direction.ASC)
                        .on("finished", Sort.Direction.ASC)
                        .on("createdAt", Sort.Direction.DESC)
        );
        ensureCompoundIndex(
                Match.class,
                "match_league_created_idx",
                new Index()
                        .named("match_league_created_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("finished", Sort.Direction.ASC)
                        .on("createdAt", Sort.Direction.ASC)
        );
        ensureCompoundIndex(
                Match.class,
                "match_season_week_idx",
                new Index()
                        .named("match_season_week_idx")
                        .on("seasonId", Sort.Direction.ASC)
                        .on("matchweek", Sort.Direction.ASC)
        );
        ensureCompoundIndex(
                Match.class,
                "match_home_players_idx",
                new Index()
                        .named("match_home_players_idx")
                        .on("homeSide.players.playerId", Sort.Direction.ASC)
        );
        ensureCompoundIndex(
                Match.class,
                "match_away_players_idx",
                new Index()
                        .named("match_away_players_idx")
                        .on("awaySide.players.playerId", Sort.Direction.ASC)
        );

        ensureCompoundIndex(
                PlayerRatingHistory.class,
                "prh_league_player_lastmatch_idx",
                new Index()
                        .named("prh_league_player_lastmatch_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("playerId", Sort.Direction.ASC)
                        .on("lastMatchAt", Sort.Direction.DESC)
        );
        ensureCompoundIndex(
                PlayerRatingHistory.class,
                "prh_league_format_player_lastmatch_idx",
                new Index()
                        .named("prh_league_format_player_lastmatch_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("matchFormat", Sort.Direction.ASC)
                        .on("playerId", Sort.Direction.ASC)
                        .on("lastMatchAt", Sort.Direction.DESC)
        );
        ensureCompoundIndex(
                PlayerRatingHistory.class,
                "prh_league_lastmatch_idx",
                new Index()
                        .named("prh_league_lastmatch_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("lastMatchAt", Sort.Direction.ASC)
        );
        ensureCompoundIndex(
                Matchweek.class,
                "matchweek_season_week_uidx",
                new Index()
                        .named("matchweek_season_week_uidx")
                        .on("seasonId", Sort.Direction.ASC)
                        .on("matchweek", Sort.Direction.ASC)
                        .unique()
        );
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
        ensureCompoundIndex(
                LeaguePlayerAlias.class,
                "league_player_alias_idx",
                new Index()
                        .named("league_player_alias_idx")
                        .on("leagueId", Sort.Direction.ASC)
                        .on("playerId", Sort.Direction.ASC)
                        .unique()
        );
        ensureCompoundIndex(
                PlayerClaimRequest.class,
                "pcr_claimant_status_idx",
                new Index()
                        .named("pcr_claimant_status_idx")
                        .on("claimantUserId", Sort.Direction.ASC)
                        .on("status", Sort.Direction.ASC)
        );
        ensureCompoundIndex(
                PlayerClaimRequest.class,
                "pcr_manager_status_idx",
                new Index()
                        .named("pcr_manager_status_idx")
                        .on("managerUserId", Sort.Direction.ASC)
                        .on("status", Sort.Direction.ASC)
        );
        ensureCompoundIndex(
                PlayerClaimRequest.class,
                "pcr_pending_unique_idx",
                new Index()
                        .named("pcr_pending_unique_idx")
                        .on("playerId", Sort.Direction.ASC)
                        .on("claimantUserId", Sort.Direction.ASC)
                        .unique()
                        .partial(PartialIndexFilter.of(Criteria.where("status").is(PlayerClaimRequest.STATUS_PENDING)))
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

    private void backfillSeasonsCompetitionType() {
        Query query = new Query(new Criteria().orOperator(
                Criteria.where("competitionType").exists(false),
                Criteria.where("competitionType").is(null),
                Criteria.where("competitionType").is("")
        ));
        Update update = new Update().set("competitionType", Season.COMPETITION_TYPE_SEASON);
        var result = mongoTemplate.updateMulti(query, update, Season.class);
        if (result.getModifiedCount() > 0) {
            log.info(">>> Backfilled competitionType=SEASON for {} existing seasons", result.getModifiedCount());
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

        // Indeksy unikalne Player (partial) tworzy PlayerUserMigrationRunner po migracji danych;
        // stary globalny player_alias_normalized_idx zostaje nietknięty do czasu wymiany.
    }

    /**
     * Tworzy indeks pod daną nazwą. Gdy indeks o tej nazwie istnieje, ale z innymi opcjami
     * (unique / partialFilterExpression / klucze) - loguje ERROR i zwraca false.
     */
    public boolean ensurePartialUniqueIndex(Class<?> entityClass, String indexName, String keyField, Index index) {
        try {
            var ops = mongoTemplate.indexOps(entityClass);
            IndexInfo existing = ops.getIndexInfo().stream()
                    .filter(idx -> indexName.equals(idx.getName()))
                    .findFirst()
                    .orElse(null);
            if (existing != null) {
                boolean sameOptions = existing.isUnique()
                        && existing.isIndexForFields(List.of(keyField))
                        && existing.getPartialFilterExpression() != null
                        && existing.getPartialFilterExpression().contains("$type");
                if (!sameOptions) {
                    log.error(">>> Indeks {} na {} istnieje z niezgodnymi opcjami (unique={}, partial={}) - wymaga ręcznej wymiany",
                            indexName, entityClass.getSimpleName(), existing.isUnique(), existing.getPartialFilterExpression());
                }
                return sameOptions;
            }
            ops.createIndex(index);
            log.info(">>> Created partial unique index {} on {}", indexName, entityClass.getSimpleName());
            return true;
        } catch (Exception ex) {
            log.error(">>> Nie udało się utworzyć indeksu {} na {}: {}", indexName, entityClass.getSimpleName(), ex.getMessage());
            return false;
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

    private void backfillSeasonsMatchFormat() {
        List<League> leagues = leagueRepository.findAll();
        java.util.Map<String, String> legacyLeagueFormats = new java.util.HashMap<>();
        for (League l : leagues) {
            if (l.getId() != null) {
                legacyLeagueFormats.put(l.getId(), LeagueMatchFormat.fromString(l.getMatchFormat()).name());
            }
        }

        List<Season> allSeasons = seasonRepository.findAll();
        int updatedCount = 0;
        for (Season s : allSeasons) {
            String rawFormat = s.getMatchFormat();
            boolean missingOrMixed = rawFormat == null
                    || rawFormat.isBlank()
                    || "MIXED".equalsIgnoreCase(rawFormat.trim());
            if (!missingOrMixed) {
                continue;
            }
            String resolvedFormat;
            if (s.isCup() && s.getCupConfig() != null && s.getCupConfig().getMatchFormat() != null) {
                resolvedFormat = s.getCupConfig().getMatchFormat().name();
            } else {
                resolvedFormat = legacyLeagueFormats.getOrDefault(
                        s.getLeagueId(),
                        LeagueMatchFormat.DEFAULT.name()
                );
            }
            s.setMatchFormat(resolvedFormat);
            seasonRepository.save(s);
            updatedCount++;
        }
        if (updatedCount > 0) {
            log.info(">>> Backfilled matchFormat (1v1/2v2) for {} existing seasons/cups", updatedCount);
        }
    }

    private boolean backfillRatingHistoryMatchFormats() {
        List<League> leagues = leagueRepository.findAll();
        List<String> existingLeagueIds = leagues.stream()
                .map(League::getId)
                .filter(java.util.Objects::nonNull)
                .toList();
        if (existingLeagueIds.isEmpty()) {
            return false;
        }

        Query missingFormatQuery = new Query(new Criteria().andOperator(
                Criteria.where("leagueId").in(existingLeagueIds),
                new Criteria().orOperator(
                        Criteria.where("matchFormat").exists(false),
                        Criteria.where("matchFormat").is(null),
                        Criteria.where("matchFormat").is("")
                )
        ));

        List<String> affectedLeagueIds = mongoTemplate.findDistinct(
                missingFormatQuery,
                "leagueId",
                PlayerRatingHistory.class,
                String.class
        );
        if (affectedLeagueIds.isEmpty()) {
            return false;
        }

        for (String leagueId : affectedLeagueIds) {
            ratingHistoryService.recalculateFullLeagueHistory(leagueId);
        }
        log.info(">>> Przeliczono historię ELO per format dla {} lig", affectedLeagueIds.size());
        return affectedLeagueIds.size() == existingLeagueIds.size();
    }

    private void migrateToEloV2IfNeeded(boolean alreadyRecalculatedAll) {
        final String migrationId = "elo_v2_adaptive_k_2026_12";
        var migrations = mongoTemplate.getCollection("app_migrations");
        if (migrations.find(new org.bson.Document("_id", migrationId)).first() != null) {
            return;
        }

        int recalculatedCount = 0;
        if (!alreadyRecalculatedAll) {
            List<League> leagues = leagueRepository.findAll();
            for (League league : leagues) {
                if (league.getId() != null) {
                    ratingHistoryService.recalculateFullLeagueHistory(league.getId());
                    recalculatedCount++;
                }
            }
            log.info(">>> ELO v2 (Adaptive K + re-kalibracja >=180d): przeliczono historię dla {} lig", recalculatedCount);
        }

        migrations.insertOne(new org.bson.Document("_id", migrationId)
                .append("appliedAt", java.time.Instant.now().toString())
                .append("recalculatedLeagues", recalculatedCount));
    }

    private void backfillTeamCountriesIfNeeded() {
        final String migrationId = "team_country_pl_en_backfill_2026_12";
        var migrations = mongoTemplate.getCollection("app_migrations");
        if (migrations.find(new org.bson.Document("_id", migrationId)).first() != null) {
            return;
        }

        List<Team> teams = mongoTemplate.findAll(Team.class);
        BulkOperations bulkOps = mongoTemplate.bulkOps(BulkOperations.BulkMode.UNORDERED, Team.class);
        int updatedCount = 0;

        for (Team team : teams) {
            if (team.getId() == null) {
                continue;
            }
            String prevCountry = team.getCountry();
            String prevEn = team.getCountryEn();
            String prevPl = team.getCountryPl();

            TeamType effectiveType = team.getEffectiveType();
            boolean hasAnyCountry = !isBlank(prevCountry) || !isBlank(prevEn) || !isBlank(prevPl);

            if (hasAnyCountry) {
                TeamCountryCatalog.syncTeamCountries(team, effectiveType);
            } else if (effectiveType.isNationalTeam()) {
                var resolved = TeamCountryCatalog.resolveNationalTeamCountry(
                        team.getNamePl(), team.getNameEn(), team.getName());
                if (resolved.isPresent()) {
                    team.setCountryEn(resolved.get().en());
                    team.setCountryPl(resolved.get().pl());
                    team.setCountry(resolved.get().en());
                } else {
                    String fallbackEn = firstNonBlank(team.getNameEn(), team.getName(), team.getNamePl());
                    String fallbackPl = firstNonBlank(team.getNamePl(), team.getName(), team.getNameEn());
                    if (fallbackEn != null || fallbackPl != null) {
                        team.setCountryEn(fallbackEn != null ? fallbackEn : fallbackPl);
                        team.setCountryPl(fallbackPl != null ? fallbackPl : fallbackEn);
                        team.setCountry(team.getCountryEn());
                    }
                }
            } else {
                var guessed = TeamCountryCatalog.guessClubCountry(team);
                if (guessed.isPresent()) {
                    team.setCountryEn(guessed.get().en());
                    team.setCountryPl(guessed.get().pl());
                    team.setCountry(guessed.get().en());
                }
            }

            if (!java.util.Objects.equals(prevCountry, team.getCountry())
                    || !java.util.Objects.equals(prevEn, team.getCountryEn())
                    || !java.util.Objects.equals(prevPl, team.getCountryPl())) {
                Query idQuery = new Query(Criteria.where("_id").is(team.getId()));
                Update update = new Update()
                        .set("country", team.getCountry())
                        .set("countryEn", team.getCountryEn())
                        .set("countryPl", team.getCountryPl());
                bulkOps.updateOne(idQuery, update);
                updatedCount++;
            }
        }

        if (updatedCount > 0) {
            bulkOps.execute();
            log.info(">>> Backfilled countryEn/countryPl for {} teams", updatedCount);
        }

        migrations.insertOne(new org.bson.Document("_id", migrationId)
                .append("appliedAt", java.time.Instant.now().toString())
                .append("updatedTeams", updatedCount));
    }

    private void migrateTeamClassificationAndCountriesV2IfNeeded() {
        final String migrationId = "team_classification_and_countries_v2_2026_12";
        var migrations = mongoTemplate.getCollection("app_migrations");
        if (migrations.find(new org.bson.Document("_id", migrationId)).first() != null) {
            return;
        }

        List<Team> teams = mongoTemplate.findAll(Team.class);
        BulkOperations bulkOps = mongoTemplate.bulkOps(BulkOperations.BulkMode.UNORDERED, Team.class);
        int updatedCount = 0;

        for (Team team : teams) {
            if (team.getId() == null) {
                continue;
            }
            Integer prevType = team.getType();
            String prevCountry = team.getCountry();
            String prevEn = team.getCountryEn();
            String prevPl = team.getCountryPl();

            TeamType classified = TeamCountryCatalog.classifyTeamType(team);
            team.setType(classified.getCode());

            if (classified.isNationalTeam()) {
                var resolved = TeamCountryCatalog.resolveNationalTeamCountry(
                        team.getNamePl(), team.getNameEn(), team.getName());
                if (resolved.isPresent()) {
                    team.setCountryEn(resolved.get().en());
                    team.setCountryPl(resolved.get().pl());
                    team.setCountry(resolved.get().en());
                } else {
                    TeamCountryCatalog.syncTeamCountries(team, classified);
                }
            } else {
                boolean hasAnyCountry = !isBlank(prevCountry) || !isBlank(prevEn) || !isBlank(prevPl);
                if (hasAnyCountry) {
                    TeamCountryCatalog.syncTeamCountries(team, classified);
                } else {
                    var guessed = TeamCountryCatalog.guessClubCountry(team);
                    if (guessed.isPresent()) {
                        team.setCountryEn(guessed.get().en());
                        team.setCountryPl(guessed.get().pl());
                        team.setCountry(guessed.get().en());
                    }
                }
            }

            if (!java.util.Objects.equals(prevType, team.getType())
                    || !java.util.Objects.equals(prevCountry, team.getCountry())
                    || !java.util.Objects.equals(prevEn, team.getCountryEn())
                    || !java.util.Objects.equals(prevPl, team.getCountryPl())) {
                Query idQuery = new Query(Criteria.where("_id").is(team.getId()));
                Update update = new Update()
                        .set("type", team.getType())
                        .set("country", team.getCountry())
                        .set("countryEn", team.getCountryEn())
                        .set("countryPl", team.getCountryPl());
                bulkOps.updateOne(idQuery, update);
                updatedCount++;
            }
        }

        if (updatedCount > 0) {
            bulkOps.execute();
            log.info(">>> Team classification & country sync v2 updated {} teams", updatedCount);
        }

        migrations.insertOne(new org.bson.Document("_id", migrationId)
                .append("appliedAt", java.time.Instant.now().toString())
                .append("updatedTeams", updatedCount));
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return null;
    }
}