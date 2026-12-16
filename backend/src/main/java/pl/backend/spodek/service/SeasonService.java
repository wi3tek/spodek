package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.aggregation.ConditionalOperators;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.dto.StatsDto;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeagueMatchFormat;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.repository.LeagueIdProjection;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.stats.StatsCutoffConstants;
import pl.backend.spodek.service.stats.StatsService;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
@Slf4j
public class SeasonService {

    private final MatchRepository matchRepository;
    private final MatchweekRepository matchweekRepository;
    private final AdminService adminService;
    private final SeasonRepository seasonRepository;
    private final LeagueRepository leagueRepository;
    private final PlayerRatingHistoryRepository ratingHistoryRepository;
    private final PlayerRepository playerRepository;
    private final NotificationService notificationService;
    private final LeagueAccessService accessService;
    private final LimitsProperties limitsProperties;
    private final StatsService statsService;
    private final CupScheduleService cupScheduleService;
    private final MongoTemplate mongoTemplate;
    private final CacheEvictionService cacheEvictionService;

    @Value("${app.cup.enabled:false}")
    private boolean cupEnabled;

    private static final String ALPHANUMERIC = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    private final SecureRandom secureRandom = new SecureRandom();

    public static final Comparator<SeasonTableEntryDTO> SEASON_TABLE_PERFORMANCE_COMPARATOR =
            Comparator.comparing(
                            (SeasonTableEntryDTO e) -> e.getWinRatio() != null ? e.getWinRatio() : BigDecimal.ZERO,
                            Comparator.reverseOrder()
                    )
                    .thenComparing(Comparator.comparingInt(SeasonTableEntryDTO::getPoints).reversed())
                    .thenComparing(Comparator.comparingInt(SeasonTableEntryDTO::getGoalDifference).reversed())
                    .thenComparing(Comparator.comparingInt(SeasonTableEntryDTO::getGoalsScored).reversed())
                    .thenComparing(e -> e.getAlias() != null ? e.getAlias() : "", String.CASE_INSENSITIVE_ORDER)
                    .thenComparing(e -> e.getPlayerId() != null ? e.getPlayerId() : "");

    public static final Comparator<SeasonTableEntryDTO> SEASON_TABLE_POINTS_COMPARATOR =
            Comparator.comparingInt(SeasonTableEntryDTO::getPoints).reversed()
                    .thenComparing(Comparator.comparingInt(SeasonTableEntryDTO::getGoalDifference).reversed())
                    .thenComparing(Comparator.comparingInt(SeasonTableEntryDTO::getGoalsScored).reversed())
                    .thenComparing(
                            (SeasonTableEntryDTO e) -> e.getWinRatio() != null ? e.getWinRatio() : BigDecimal.ZERO,
                            Comparator.reverseOrder()
                    )
                    .thenComparing(e -> e.getAlias() != null ? e.getAlias() : "", String.CASE_INSENSITIVE_ORDER)
                    .thenComparing(e -> e.getPlayerId() != null ? e.getPlayerId() : "");

    public static final Comparator<SeasonTableEntryDTO> SEASON_TABLE_ELO_COMPARATOR =
            Comparator.comparing(
                            (SeasonTableEntryDTO e) -> e.getCurrentElo() != null ? e.getCurrentElo() : BigDecimal.ZERO,
                            Comparator.reverseOrder()
                    )
                    .thenComparing(SEASON_TABLE_PERFORMANCE_COMPARATOR);

    public record CupChampions(
            String cupChampionName,
            String cupPlayerChampionId,
            String cupPlayerChampionAlias
    ) {
        public static final CupChampions EMPTY = new CupChampions(null, null, null);
    }

    public List<Season> getSeasonsByLeague(String leagueId) {
        accessService.assertCanViewLeague(leagueId);
        List<Season> seasons = seasonRepository.findByLeagueId(leagueId);

        List<String> missingLastMatchSeasonIds = seasons.stream()
                .filter(s -> !Season.STATUS_FINISHED.equalsIgnoreCase(s.getStatus())
                        && s.getLastMatchAt() == null
                        && s.getId() != null)
                .map(Season::getId)
                .toList();

        if (!missingLastMatchSeasonIds.isEmpty()) {
            if (mongoTemplate != null) {
                Aggregation agg = Aggregation.newAggregation(
                        Aggregation.match(Criteria.where("seasonId").in(missingLastMatchSeasonIds)),
                        Aggregation.project("seasonId")
                                .and(ConditionalOperators.ifNull("updatedAt").thenValueOf("createdAt"))
                                .as("activityAt"),
                        Aggregation.group("seasonId").max("activityAt").as("lastMatchAt")
                );
                Map<String, LocalDateTime> lastMatchMap = new HashMap<>();
                for (SeasonLastMatchRow row : mongoTemplate.aggregate(agg, Match.class, SeasonLastMatchRow.class).getMappedResults()) {
                    if (row.id() != null && row.lastMatchAt() != null) {
                        lastMatchMap.put(row.id(), row.lastMatchAt());
                    }
                }
                for (Season s : seasons) {
                    if (s.getLastMatchAt() == null && s.getId() != null) {
                        LocalDateTime resolved = lastMatchMap.get(s.getId());
                        if (resolved != null) {
                            s.setLastMatchAt(resolved);
                        }
                    }
                }
            } else {
                for (Season s : seasons) {
                    if (!Season.STATUS_FINISHED.equalsIgnoreCase(s.getStatus()) && s.getLastMatchAt() == null) {
                        matchRepository.findFirstBySeasonIdOrderByUpdatedAtDescCreatedAtDesc(s.getId())
                                .map(m -> m.getUpdatedAt() != null ? m.getUpdatedAt() : m.getCreatedAt())
                                .ifPresent(s::setLastMatchAt);
                    }
                }
            }
        }

        Comparator<LocalDateTime> descNullsLast = Comparator.nullsLast(Comparator.reverseOrder());
        return seasons.stream()
                .sorted((a, b) -> {
                    boolean aFinished = Season.STATUS_FINISHED.equalsIgnoreCase(a.getStatus());
                    boolean bFinished = Season.STATUS_FINISHED.equalsIgnoreCase(b.getStatus());
                    if (aFinished != bFinished) {
                        return Boolean.compare(aFinished, bFinished);
                    }
                    if (!aFinished) {
                        int byMatch = descNullsLast.compare(a.getLastMatchAt(), b.getLastMatchAt());
                        if (byMatch != 0) return byMatch;
                        int byStart = descNullsLast.compare(a.getStartDate(), b.getStartDate());
                        if (byStart != 0) return byStart;
                    } else {
                        int byStart = descNullsLast.compare(a.getStartDate(), b.getStartDate());
                        if (byStart != 0) return byStart;
                        int byEnd = descNullsLast.compare(a.getEndDate(), b.getEndDate());
                        if (byEnd != 0) return byEnd;
                    }
                    return descNullsLast.compare(a.getCreatedAt(), b.getCreatedAt());
                })
                .toList();
    }

    public Season createSeason(Season season) {
        League league = accessService.assertCanManageLeague(season.getLeagueId());
        AppUser user = accessService.getCurrentUser();
        String ownerPlan = accessService.resolveOwnerPlan(league, user);
        LimitsProperties.PlanLimits planLimits = limitsProperties.forPlan(ownerPlan);

        if (seasonRepository.countByLeagueId(league.getId()) >= planLimits.maxSeasonsPerLeague()) {
            String hint = AppUser.PLAN_FREE.equals(ownerPlan)
                    ? " Przejdź na plan PRO, aby tworzyć więcej sezonów."
                    : "";
            throw new IllegalStateException("Osiągnięto limit " + planLimits.maxSeasonsPerLeague()
                    + " sezonów w tej lidze dla planu " + ownerPlan + "." + hint);
        }

        if (season.getStatus() == null) {
            season.setStatus("ACTIVE");
        } else {
            season.setStatus("FINISHED".equalsIgnoreCase(season.getStatus()) ? "FINISHED" : "ACTIVE");
        }

        season.setId(null);
        season.setCompetitionType(normalizeCompetitionType(season.getCompetitionType()));


        if (Season.COMPETITION_TYPE_CUP.equals(season.getCompetitionType())) {
            if (!cupEnabled) {
                throw new org.springframework.security.access.AccessDeniedException(
                        "Tworzenie nowych pucharów jest obecnie wyłączone."
                );
            }
            season.setCupConfig(normalizeCupConfig(season.getCupConfig()));
            season.setMatchFormat(season.getCupConfig().getMatchFormat().name());
            if (cupScheduleService != null) {
                cupScheduleService.initializeScheduleForNewCup(season);
            }
        } else {
            season.setCupConfig(null);
            season.setMatchFormat(LeagueMatchFormat.fromString(season.getMatchFormat()).name());
            season.setTableSortBy(normalizeSeasonTableSortBy(season.getTableSortBy()));
        }
        season.setName(InputSanitizer.trimBounded(season.getName(), "Nazwa sezonu", 80, true));
        season.setImage(InputSanitizer.normalizeHttpUrl(season.getImage(), "URL tła sezonu", 1024));
        season.setLogoUrl(InputSanitizer.normalizeHttpUrl(season.getLogoUrl(), "URL loga sezonu", 1024));
        season.setMatchmakingMode(normalizeMatchmakingMode(season.getMatchmakingMode()));
        season.setMinPlayerMatchAmount(season.getMinPlayerMatchAmount() == null ? 0 : Math.clamp(season.getMinPlayerMatchAmount(), 0, 200));
        if (season.getEditorUserIds() != null) {
            season.setEditorUserIds(normalizeAndValidateEditors(
                    season.getEditorUserIds(), league.getOwnerId(), ownerPlan, planLimits.maxEditorsPerSeason()));
        }

        season.setStartDate(LocalDateTime.now());
        season.setLiveCode(generateUniqueLiveCode());

        return seasonRepository.save(season);
    }

    public Season updateSeason(String id, Season season) {
        return seasonRepository.findById(id)
                .map(existing -> {
                    League league = accessService.assertCanManageLeague(existing.getLeagueId());
                    AppUser user = accessService.getCurrentUser();
                    String ownerPlan = accessService.resolveOwnerPlan(league, user);
                    LimitsProperties.PlanLimits planLimits = limitsProperties.forPlan(ownerPlan);

                    String normalizedStatus = "FINISHED".equalsIgnoreCase(season.getStatus()) ? "FINISHED" : "ACTIVE";
                    boolean transitioningToFinished = !"FINISHED".equalsIgnoreCase(existing.getStatus())
                            && "FINISHED".equalsIgnoreCase(normalizedStatus);
                    boolean transitioningToActive = "FINISHED".equalsIgnoreCase(existing.getStatus())
                            && "ACTIVE".equalsIgnoreCase(normalizedStatus);

                    String effectiveType = existing.getEffectiveCompetitionType();
                    existing.setCompetitionType(effectiveType);

                    Season.CupConfig previousCupConfig = existing.getCupConfig();
                    boolean previousUniqueTeams = existing.isUniqueTeams();
                    Integer previousMinMatches = existing.getMinPlayerMatchAmount();

                    existing.setName(InputSanitizer.trimBounded(season.getName(), "Nazwa sezonu", 80, true));
                    existing.setUniqueTeams(season.isUniqueTeams());
                    existing.setMinPlayerMatchAmount(season.getMinPlayerMatchAmount() == null ? 0 : Math.clamp(season.getMinPlayerMatchAmount(), 0, 200));
                    existing.setImage(InputSanitizer.normalizeHttpUrl(season.getImage(), "URL tła sezonu", 1024));
                    existing.setStatus(normalizedStatus);
                    existing.setLogoUrl(InputSanitizer.normalizeHttpUrl(season.getLogoUrl(), "URL loga sezonu", 1024));
                    if (season.getMatchmakingMode() != null) {
                        existing.setMatchmakingMode(normalizeMatchmakingMode(season.getMatchmakingMode()));
                    }
                    if (!Season.COMPETITION_TYPE_CUP.equals(effectiveType) && season.getTableSortBy() != null) {
                        existing.setTableSortBy(normalizeSeasonTableSortBy(season.getTableSortBy()));
                    }
                    if (season.getEditorUserIds() != null) {
                        existing.setEditorUserIds(normalizeAndValidateEditors(
                                season.getEditorUserIds(), league.getOwnerId(), ownerPlan, planLimits.maxEditorsPerSeason()));
                    }

                    Season.CupConfig normalizedNextCupConfig = null;
                    if (Season.COMPETITION_TYPE_CUP.equals(effectiveType) && season.getCupConfig() != null) {
                        normalizedNextCupConfig = normalizeCupConfig(season.getCupConfig());
                        existing.setMatchFormat(normalizedNextCupConfig.getMatchFormat().name());
                        if (previousCupConfig != null && !haveCupRulesChanged(
                                previousCupConfig,
                                normalizedNextCupConfig,
                                previousUniqueTeams,
                                existing.isUniqueTeams(),
                                previousMinMatches,
                                existing.getMinPlayerMatchAmount())) {
                            normalizedNextCupConfig.setManualTieResolutions(previousCupConfig.getManualTieResolutions());
                            normalizedNextCupConfig.setTieResolutionRequired(previousCupConfig.isTieResolutionRequired());
                        }
                        existing.setCupConfig(normalizedNextCupConfig);

                        boolean hasPlayedOrWalkover = cupScheduleService != null
                                ? cupScheduleService.hasPlayedOrWalkoverActivity(id, previousCupConfig)
                                : matchRepository.existsBySeasonId(id);

                        boolean drawInProgress = previousCupConfig != null
                                && Season.CupConfig.DRAW_STATUS_IN_PROGRESS.equalsIgnoreCase(previousCupConfig.getDrawStatus());
                        boolean rulesChanged = haveCupRulesChanged(
                                previousCupConfig,
                                normalizedNextCupConfig,
                                previousUniqueTeams,
                                existing.isUniqueTeams(),
                                previousMinMatches,
                                existing.getMinPlayerMatchAmount());

                        if (hasPlayedOrWalkover && rulesChanged) {
                            throw new IllegalStateException(
                                    "Nie można modyfikować struktury, zasad ani uczestników pucharu po rozegraniu pierwszego meczu. Usuń wyniki meczów, aby odblokować edycję."
                            );
                        }
                        if (drawInProgress && rulesChanged) {
                            throw new IllegalStateException(
                                    "Nie można modyfikować struktury ani uczestników pucharu w trakcie losowania LIVE. Zresetuj losowanie, aby odblokować edycję."
                            );
                        }

                        if (!rulesChanged && previousCupConfig != null) {
                            if (normalizedNextCupConfig.getDrawnPots().isEmpty()
                                    && previousCupConfig.getDrawnPots() != null
                                    && !previousCupConfig.getDrawnPots().isEmpty()) {
                                normalizedNextCupConfig.setDrawnPots(new ArrayList<>(previousCupConfig.getDrawnPots()));
                            }
                            if (normalizedNextCupConfig.getDrawnEntryIds().isEmpty()
                                    && previousCupConfig.getDrawnEntryIds() != null
                                    && !previousCupConfig.getDrawnEntryIds().isEmpty()) {
                                normalizedNextCupConfig.setDrawnEntryIds(new ArrayList<>(previousCupConfig.getDrawnEntryIds()));
                            }
                            if (normalizedNextCupConfig.getLastDrawEvent() == null
                                    && previousCupConfig.getLastDrawEvent() != null) {
                                normalizedNextCupConfig.setLastDrawEvent(previousCupConfig.getLastDrawEvent());
                            }
                        }

                        if (!hasPlayedOrWalkover
                                && cupScheduleService != null
                                && cupScheduleService.shouldRebuildSchedule(previousCupConfig, normalizedNextCupConfig)) {
                            cupScheduleService.initializeScheduleForNewCup(existing);
                        } else if (previousCupConfig != null) {
                            if (previousCupConfig.getGroupFixtures() != null && !previousCupConfig.getGroupFixtures().isEmpty()) {
                                normalizedNextCupConfig.setGroupFixtures(previousCupConfig.getGroupFixtures());
                            }
                            if ((normalizedNextCupConfig.getCupBracketSlots() == null
                                    || normalizedNextCupConfig.getCupBracketSlots().isEmpty())
                                    && previousCupConfig.getCupBracketSlots() != null
                                    && !previousCupConfig.getCupBracketSlots().isEmpty()) {
                                normalizedNextCupConfig.setCupBracketSlots(previousCupConfig.getCupBracketSlots());
                            }
                        }
                    }

                    if ("FINISHED".equalsIgnoreCase(season.getStatus())
                            && (transitioningToFinished || season.getEndDate() == null)) {
                        existing.setEndDate(resolveSeasonEndDate(id));
                    } else {
                        existing.setEndDate(season.getEndDate());
                    }

                    if (transitioningToFinished && statsService != null) {
                        existing.setMilestonesSnapshot(
                                statsService.buildSeasonMilestonesSnapshot(existing.getLeagueId(), id)
                        );
                    } else if (transitioningToActive) {
                        existing.setMilestonesSnapshot(null);
                        existing.setCupChampionSummary(null);
                    }

                    if (!Season.COMPETITION_TYPE_CUP.equals(effectiveType)
                            && season.getMatchFormat() != null
                            && !season.getMatchFormat().isBlank()) {
                        String nextFormat = LeagueMatchFormat.fromString(season.getMatchFormat()).name();
                        if (!nextFormat.equals(existing.getEffectiveMatchFormat().name())
                                && matchRepository.existsBySeasonId(id)) {
                            throw new IllegalStateException(
                                    "Nie można zmienić formatu rozgrywek (1v1 / 2v2) po rozegraniu pierwszego meczu w sezonie."
                            );
                        }
                        existing.setMatchFormat(nextFormat);
                    }

                    if (transitioningToFinished && Season.COMPETITION_TYPE_CUP.equals(effectiveType)) {
                        CupChampions computed = computeCupChampionsLightweight(existing, resolveFinalWinnerName(existing));
                        existing.setCupChampionSummary(toChampionSummary(computed));
                    }

                    Season saved = seasonRepository.save(existing);
                    if (cacheEvictionService != null) {
                        cacheEvictionService.evictForSeasonUpdate(saved.getLeagueId(), saved.getId(), saved.getLiveCode());
                    }

                    if (Season.COMPETITION_TYPE_CUP.equals(effectiveType)
                            && normalizedNextCupConfig != null
                            && matchRepository.existsBySeasonId(id)
                            && haveCupRulesChanged(
                                    previousCupConfig,
                                    normalizedNextCupConfig,
                                    previousUniqueTeams,
                                    saved.isUniqueTeams(),
                                    previousMinMatches,
                                    saved.getMinPlayerMatchAmount())) {
                        notifyLeagueCupRulesChanged(league, saved);
                    }

                    return saved;
                })
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu"));
    }

    public boolean hasPlayedMatches(String seasonId) {
        if (seasonId == null || seasonId.isBlank()) {
            return false;
        }
        return matchRepository.existsBySeasonId(seasonId);
    }

    public Set<String> getSeasonIdsWithMatches(Collection<String> seasonIds) {
        if (seasonIds == null || seasonIds.isEmpty()) {
            return Set.of();
        }
        if (mongoTemplate != null) {
            return new HashSet<>(mongoTemplate.findDistinct(
                    new Query(Criteria.where("seasonId").in(seasonIds)),
                    "seasonId",
                    Match.class,
                    String.class
            ));
        }
        Set<String> result = new HashSet<>();
        for (String id : seasonIds) {
            if (hasPlayedMatches(id)) {
                result.add(id);
            }
        }
        return result;
    }

    public void deleteSeason(String seasonId) {
        Season existing = accessService.getSeasonOrThrow(seasonId);
        accessService.assertCanManageLeague(existing.getLeagueId());

        if (existing.isCup()) {
            Season.CupConfig cupConfig = existing.getCupConfig();
            boolean hasActivity = matchRepository.existsBySeasonId(seasonId)
                    || (cupScheduleService != null
                        && cupConfig != null
                        && cupScheduleService.hasPlayedOrWalkoverActivity(seasonId, cupConfig));
            if (hasActivity) {
                throw new IllegalStateException("Nie można usunąć pucharu, ponieważ zawiera rozegrane mecze lub walkowery.");
            }
        } else if (matchRepository.existsBySeasonId(seasonId)) {
            throw new IllegalStateException("Nie można usunąć sezonu, ponieważ zawiera rozegrane mecze.");
        }

        matchweekRepository.deleteBySeasonId(seasonId);
        seasonRepository.delete(existing);
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForSeasonDelete(existing.getLeagueId(), seasonId, existing.getLiveCode());
        }
        log.info("🗑️ Usunięto sezon {} z ligi {}", seasonId, existing.getLeagueId());
    }

    private Set<String> normalizeAndValidateEditors(
            Set<String> rawEditorIds,
            String ownerId,
            String ownerPlan,
            int maxEditors
    ) {
        Set<String> cleaned = rawEditorIds.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .filter(s -> ownerId == null || !ownerId.equals(s))
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (cleaned.size() > maxEditors) {
            String hint = AppUser.PLAN_FREE.equals(ownerPlan)
                    ? " Przejdź na plan PRO, aby dodać więcej edytorów."
                    : "";
            throw new IllegalStateException("Osiągnięto limit " + maxEditors
                    + " edytorów na sezon w planie " + ownerPlan + "." + hint);
        }
        return cleaned;
    }

    private LocalDateTime resolveSeasonEndDate(String seasonId) {
        return matchRepository.findFirstBySeasonIdOrderByCreatedAtDesc(seasonId)
                .map(Match::getCreatedAt)
                .map(lastMatchTime -> lastMatchTime.plusMinutes(10))
                .orElseGet(LocalDateTime::now);
    }

    public static boolean isPlayerTableEnabled(Season season) {
        if (season == null || !season.isCup()) {
            return true;
        }
        Season.CupConfig cfg = season.getCupConfig();
        if (cfg == null) {
            return false;
        }
        String mode = cfg.getBracketMode() != null
                ? cfg.getBracketMode()
                : Season.CupConfig.BRACKET_MODE_CLUB_TEAMS;
        return Season.CupConfig.BRACKET_MODE_CLUB_TEAMS.equalsIgnoreCase(mode);
    }

    public CupChampions resolveCupChampions(Season season) {
        return resolveCupChampions(season, null);
    }

    public CupChampions resolveCupChampions(Season season, List<SeasonTableEntryDTO> precomputedTable) {
        if (season == null || !season.isCup()) {
            return CupChampions.EMPTY;
        }
        String cupChampionName = resolveFinalWinnerName(season);

        if (precomputedTable == null && season.getCupChampionSummary() != null) {
            Season.CupChampionSummary summary = season.getCupChampionSummary();
            String effectiveTeamChampion = (cupChampionName != null && !cupChampionName.isBlank())
                    ? cupChampionName
                    : summary.getChampionName();
            String pId = summary.getPlayerChampionId();
            String pAlias = summary.getPlayerChampionAlias();
            if (pId != null && season.getLeagueId() != null && adminService != null) {
                Player player = adminService.getPlayersMapForLeague(season.getLeagueId()).get(pId);
                if (player != null && player.getAlias() != null) {
                    pAlias = player.getAlias();
                }
            }
            return new CupChampions(effectiveTeamChampion, pId, pAlias);
        }

        boolean finalResolved = cupChampionName != null && !cupChampionName.isBlank();
        if ((Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus()) || finalResolved)
                && isPlayerTableEnabled(season)) {
            if (precomputedTable != null) {
                return extractChampionsFromTable(cupChampionName, precomputedTable);
            }
            CupChampions computed = computeCupChampionsLightweight(season, cupChampionName);
            if (Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())
                    && mongoTemplate != null
                    && season.getId() != null) {
                Season.CupChampionSummary summary = toChampionSummary(computed);
                season.setCupChampionSummary(summary);
                mongoTemplate.updateFirst(
                        new Query(Criteria.where("_id").is(season.getId())),
                        new Update().set("cupChampionSummary", summary),
                        Season.class
                );
            }
            return computed;
        }
        return new CupChampions(cupChampionName, null, null);
    }

    private CupChampions computeCupChampionsLightweight(Season season, String cupChampionName) {
        if (!isPlayerTableEnabled(season) || season.getId() == null) {
            return new CupChampions(cupChampionName, null, null);
        }
        List<Match> cupMatches = matchRepository.findBySeasonId(season.getId());
        if (cupMatches.isEmpty()) {
            return new CupChampions(cupChampionName, null, null);
        }

        String leagueId = season.getLeagueId() != null ? season.getLeagueId() : cupMatches.getFirst().getLeagueId();
        Map<String, Player> playersMap = adminService != null && leagueId != null
                ? adminService.getPlayersMapForLeague(leagueId)
                : Map.of();
        String sortBy = season.getCupConfig() != null ? season.getCupConfig().getPlayerTableSortBy() : null;
        boolean seasonFinished = Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus());
        int minMatchesRequired = resolveMinMatchesRequired(season);

        Map<String, BigDecimal> participantEloMap = null;
        if ((sortBy == null || Season.CupConfig.SORT_BY_ELO.equalsIgnoreCase(sortBy)) && leagueId != null) {
            Set<String> participantIds = collectCupParticipantIds(cupMatches);
            participantEloMap = fetchLatestParticipantElo(leagueId, season.getEffectiveMatchFormat().name(), participantIds);
        }

        List<SeasonTableEntryDTO> standings = computeRankedStandings(
                cupMatches,
                playersMap,
                minMatchesRequired,
                seasonFinished,
                sortBy,
                participantEloMap
        );
        return extractChampionsFromTable(cupChampionName, standings);
    }

    private CupChampions extractChampionsFromTable(String cupChampionName, List<SeasonTableEntryDTO> table) {
        if (table == null || table.isEmpty()) {
            return new CupChampions(cupChampionName, null, null);
        }
        SeasonTableEntryDTO leader = table.stream()
                .filter(e -> e.isQualified() && e.getRank() != null && e.getRank() == 1)
                .findFirst()
                .orElse(table.stream()
                        .filter(e -> e.getRank() != null && e.getRank() == 1)
                        .findFirst()
                        .orElse(table.getFirst()));
        return new CupChampions(
                cupChampionName,
                leader != null ? leader.getPlayerId() : null,
                leader != null ? leader.getAlias() : null
        );
    }

    private Season.CupChampionSummary toChampionSummary(CupChampions champions) {
        Season.CupChampionSummary summary = new Season.CupChampionSummary();
        summary.setChampionName(champions.cupChampionName());
        summary.setPlayerChampionId(champions.cupPlayerChampionId());
        summary.setPlayerChampionAlias(champions.cupPlayerChampionAlias());
        return summary;
    }

    private Set<String> collectCupParticipantIds(List<Match> cupMatches) {
        Set<String> ids = new HashSet<>();
        for (Match m : cupMatches) {
            collectSidePlayerIds(m.getHomeSide(), ids);
            collectSidePlayerIds(m.getAwaySide(), ids);
        }
        return ids;
    }

    private void collectSidePlayerIds(Match.MatchSide side, Set<String> out) {
        if (side == null || side.getPlayers() == null) {
            return;
        }
        for (Match.PlayerStats ps : side.getPlayers()) {
            if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                out.add(ps.getPlayerId());
            }
        }
    }

    private Map<String, BigDecimal> fetchLatestParticipantElo(
            String leagueId,
            String matchFormat,
            Set<String> participantIds
    ) {
        if (participantIds == null || participantIds.isEmpty()) {
            return Map.of();
        }
        if (mongoTemplate != null) {
            Criteria formatCriteria = LeagueMatchFormat.ONE_VS_ONE.name().equals(matchFormat)
                    ? Criteria.where("matchFormat").is(matchFormat)
                    : new Criteria().orOperator(
                            Criteria.where("matchFormat").is(matchFormat),
                            Criteria.where("matchFormat").is(null)
                    );
            Aggregation agg = Aggregation.newAggregation(
                    Aggregation.match(Criteria.where("leagueId").is(leagueId)
                            .and("playerId").in(participantIds)
                            .andOperator(formatCriteria)),
                    Aggregation.sort(org.springframework.data.domain.Sort.Direction.DESC, "createdAt"),
                    Aggregation.group("playerId").first("ratingAfter").as("ratingAfter")
            );
            Map<String, BigDecimal> result = new HashMap<>(participantIds.size() * 2);
            for (LatestEloRow row : mongoTemplate.aggregate(agg, PlayerRatingHistory.class, LatestEloRow.class).getMappedResults()) {
                if (row.id() != null && row.ratingAfter() != null) {
                    result.put(row.id(), row.ratingAfter());
                }
            }
            return result;
        }
        Map<String, BigDecimal> fallback = new HashMap<>(participantIds.size() * 2);
        for (PlayerRatingHistory rh : ratingHistoryRepository.findByLeagueIdAndPlayerIdInOrderByCreatedAtAsc(leagueId, participantIds)) {
            if (matchFormat.equals(rh.getEffectiveMatchFormat()) && rh.getRatingAfter() != null) {
                fallback.put(rh.getPlayerId(), rh.getRatingAfter());
            }
        }
        return fallback;
    }

    private record SeasonLastMatchRow(String id, LocalDateTime lastMatchAt) {}

    private record LatestEloRow(String id, BigDecimal ratingAfter) {}

    private String resolveFinalWinnerName(Season season) {
        Season.CupConfig cfg = season.getCupConfig();
        if (cfg == null || cfg.getCupBracketSlots() == null) {
            return null;
        }
        for (Season.CupBracketSlot slot : cfg.getCupBracketSlots()) {
            if (!"FINAL".equalsIgnoreCase(slot.getRound())) {
                continue;
            }
            String winnerId = slot.getWinnerEntryId();
            if (winnerId == null || winnerId.isBlank()) {
                return null;
            }
            String name = null;
            String teamId = null;
            if (winnerId.equals(slot.getHomeEntryId())) {
                name = slot.getHomeName();
                teamId = slot.getHomeTeamId();
            } else if (winnerId.equals(slot.getAwayEntryId())) {
                name = slot.getAwayName();
                teamId = slot.getAwayTeamId();
            }
            if (name != null && !name.isBlank()) {
                return name.trim();
            }
            if (teamId != null && !teamId.isBlank()) {
                var team = adminService.getTeamsMap().get(teamId);
                if (team != null) {
                    return team.getNamePl() != null && !team.getNamePl().isBlank() ? team.getNamePl() : team.getName();
                }
            }
            return null;
        }
        return null;
    }

    @Cacheable(value = "seasonTable", key = "#seasonId")
    public List<SeasonTableEntryDTO> getSeasonTable(String seasonId) {
        Season season = seasonRepository.findById(seasonId).orElse(null);
        if (season != null && !isPlayerTableEnabled(season)) {
            return Collections.emptyList();
        }
        List<Match> matches = matchRepository.findBySeasonId(seasonId).stream()
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        if (matches.isEmpty()) {
            return Collections.emptyList();
        }

        int minMatchesRequired = resolveMinMatchesRequired(season);
        boolean seasonFinished = season != null && Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus());
        String sortBy = null;
        if (season != null) {
            sortBy = (season.isCup() && season.getCupConfig() != null)
                    ? season.getCupConfig().getPlayerTableSortBy()
                    : season.getEffectiveTableSortBy();
        }

        String leagueId = matches.get(0).getLeagueId();
        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);

        String seasonFormat = season != null
                ? season.getEffectiveMatchFormat().name()
                : LeagueMatchFormat.DEFAULT.name();

        List<PlayerRatingHistory> eloHist;
        if (leagueId == null) {
            eloHist = Collections.emptyList();
        } else if (LeagueMatchFormat.ONE_VS_ONE.name().equals(seasonFormat)) {
            eloHist = ratingHistoryRepository.findByLeagueIdAndMatchFormatOrderByCreatedAtAsc(leagueId, seasonFormat);
        } else {
            eloHist = ratingHistoryRepository.findByLeagueIdAndFormatOrLegacyDefaultOrderByCreatedAtAsc(leagueId, seasonFormat);
        }

        Map<String, Map<String, BigDecimal>> eloByMatch = new HashMap<>();
        Map<String, PlayerRatingHistory> latestRatingByPlayer = new HashMap<>();
        Map<String, Integer> matchesInFormatByPlayer = new HashMap<>();

        for (PlayerRatingHistory rh : eloHist) {
            if (rh.getMatchId() != null) {
                eloByMatch.computeIfAbsent(rh.getMatchId(), k -> new HashMap<>())
                        .put(rh.getPlayerId(), rh.getRatingAfter());
            }
            if (rh.getPlayerId() != null) {
                latestRatingByPlayer.put(rh.getPlayerId(), rh);
                matchesInFormatByPlayer.merge(rh.getPlayerId(), 1, Integer::sum);
            }
        }

        Map<String, BigDecimal> currentEloMap = new HashMap<>();
        Map<String, SeasonTableEntryDTO> statsMap = new HashMap<>();

        int globalMatchIndex = 0;
        for (Match match : matches) {
            globalMatchIndex++;
            processMatchSide(statsMap, match, true, playersMap, eloByMatch, currentEloMap, globalMatchIndex, true);
            processMatchSide(statsMap, match, false, playersMap, eloByMatch, currentEloMap, globalMatchIndex, true);
        }

        Set<String> debutantIds = resolveSeasonDebutantIds(season, seasonId, leagueId, matches);

        for (SeasonTableEntryDTO entry : statsMap.values()) {
            PlayerRatingHistory latestRating = latestRatingByPlayer.get(entry.getPlayerId());
            int matchesInFormat = matchesInFormatByPlayer.getOrDefault(entry.getPlayerId(), 0);

            if (latestRating != null) {
                entry.setCurrentElo(latestRating.getRatingAfter());
                entry.setEloDifference(latestRating.getRatingDifference());
            } else {
                entry.setCurrentElo(BigDecimal.valueOf(1000));
                entry.setEloDifference(BigDecimal.ZERO);
            }
            entry.setMatchesInFormat(matchesInFormat);
            entry.setEloProvisional(matchesInFormat < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD);
            entry.setGoalDifference(entry.getGoalsScored() - entry.getGoalsLost());
            entry.setDebutant(debutantIds.contains(entry.getPlayerId()));
        }

        return rankAndSortSeasonTable(statsMap.values(), minMatchesRequired, seasonFinished, sortBy);
    }

    private Set<String> resolveSeasonDebutantIds(
            Season season,
            String seasonId,
            String leagueId,
            List<Match> seasonMatches
    ) {
        if (season != null
                && Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())
                && season.getMilestonesSnapshot() != null
                && season.getMilestonesSnapshot().getDebutants() != null) {
            return season.getMilestonesSnapshot().getDebutants().stream()
                    .map(StatsDto.SeasonDebutant::playerId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
        }
        if (leagueId == null || leagueId.isBlank() || seasonId == null || seasonId.isBlank()) {
            return Set.of();
        }
        List<Match> finishedLeagueMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Match::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        Map<String, String> firstSeasonByPlayer = new HashMap<>();
        for (Match m : finishedLeagueMatches) {
            registerFirstMatchSeason(m.getHomeSide(), m.getSeasonId(), firstSeasonByPlayer);
            registerFirstMatchSeason(m.getAwaySide(), m.getSeasonId(), firstSeasonByPlayer);
        }

        Set<String> debutants = new HashSet<>();
        for (Map.Entry<String, String> entry : firstSeasonByPlayer.entrySet()) {
            if (seasonId.equals(entry.getValue())) {
                debutants.add(entry.getKey());
            }
        }

        // Gracze rozgrywający swój absolutnie pierwszy mecz w lidze w trwającym (niezakończonym) meczu tego sezonu
        for (Match m : seasonMatches) {
            if (!m.isFinished()) {
                collectUnfinishedDebutants(m.getHomeSide(), firstSeasonByPlayer, debutants);
                collectUnfinishedDebutants(m.getAwaySide(), firstSeasonByPlayer, debutants);
            }
        }
        return debutants;
    }

    private void registerFirstMatchSeason(Match.MatchSide side, String matchSeasonId, Map<String, String> firstSeasonByPlayer) {
        if (side == null || side.getPlayers() == null || matchSeasonId == null) return;
        for (Match.PlayerStats ps : side.getPlayers()) {
            String pid = ps.getPlayerId();
            if (pid != null && !pid.isBlank()) {
                firstSeasonByPlayer.putIfAbsent(pid, matchSeasonId);
            }
        }
    }

    private void collectUnfinishedDebutants(
            Match.MatchSide side,
            Map<String, String> firstSeasonByPlayer,
            Set<String> debutants
    ) {
        if (side == null || side.getPlayers() == null) return;
        for (Match.PlayerStats ps : side.getPlayers()) {
            String pid = ps.getPlayerId();
            if (pid != null && !pid.isBlank() && !firstSeasonByPlayer.containsKey(pid)) {
                debutants.add(pid);
            }
        }
    }

    public static int resolveMinMatchesRequired(Season season) {
        if (season == null || season.getMinPlayerMatchAmount() == null || season.getMinPlayerMatchAmount() <= 0) {
            return 0;
        }
        return season.getMinPlayerMatchAmount();
    }

    public static List<SeasonTableEntryDTO> computeRankedStandings(
            List<Match> matches,
            Map<String, Player> playersMap,
            int minMatchesRequired,
            boolean seasonFinished
    ) {
        return computeRankedStandings(matches, playersMap, minMatchesRequired, seasonFinished, null, null);
    }

    public static List<SeasonTableEntryDTO> computeRankedStandings(
            List<Match> matches,
            Map<String, Player> playersMap,
            int minMatchesRequired,
            boolean seasonFinished,
            String sortBy,
            Map<String, BigDecimal> playerEloMap
    ) {
        if (matches == null || matches.isEmpty()) {
            return Collections.emptyList();
        }
        List<Match> sortedMatches = matches.stream()
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        Map<String, SeasonTableEntryDTO> statsMap = new HashMap<>();
        int globalMatchIndex = 0;
        for (Match match : sortedMatches) {
            globalMatchIndex++;
            processMatchSide(statsMap, match, true, playersMap, null, null, globalMatchIndex, false);
            processMatchSide(statsMap, match, false, playersMap, null, null, globalMatchIndex, false);
        }

        for (SeasonTableEntryDTO entry : statsMap.values()) {
            entry.setGoalDifference(entry.getGoalsScored() - entry.getGoalsLost());
            if (playerEloMap != null) {
                entry.setCurrentElo(playerEloMap.getOrDefault(entry.getPlayerId(), BigDecimal.valueOf(1000)));
            }
        }

        return rankAndSortSeasonTable(statsMap.values(), minMatchesRequired, seasonFinished, sortBy);
    }

    public static List<SeasonTableEntryDTO> rankAndSortSeasonTable(
            Collection<SeasonTableEntryDTO> entries,
            int minMatchesRequired,
            boolean seasonFinished
    ) {
        return rankAndSortSeasonTable(entries, minMatchesRequired, seasonFinished, null);
    }

    public static List<SeasonTableEntryDTO> rankAndSortSeasonTable(
            Collection<SeasonTableEntryDTO> entries,
            int minMatchesRequired,
            boolean seasonFinished,
            String sortBy
    ) {
        if (entries == null || entries.isEmpty()) {
            return Collections.emptyList();
        }
        int effectiveMin = Math.max(0, minMatchesRequired);
        for (SeasonTableEntryDTO entry : entries) {
            entry.setQualified(effectiveMin <= 0 || entry.getMatchesPlayed() >= effectiveMin);
        }

        Comparator<SeasonTableEntryDTO> baseComparator = resolveTableComparator(sortBy);
        Comparator<SeasonTableEntryDTO> comparator = seasonFinished && effectiveMin > 0
                ? Comparator.comparing(SeasonTableEntryDTO::isQualified).reversed()
                        .thenComparing(baseComparator)
                : baseComparator;

        List<SeasonTableEntryDTO> sorted = entries.stream()
                .sorted(comparator)
                .collect(Collectors.toList());

        int nextRank = 1;
        for (SeasonTableEntryDTO entry : sorted) {
            if (seasonFinished && !entry.isQualified()) {
                entry.setRank(null);
            } else {
                entry.setRank(nextRank++);
            }
        }
        return sorted;
    }

    private static Comparator<SeasonTableEntryDTO> resolveTableComparator(String sortBy) {
        if (Season.CupConfig.SORT_BY_ELO.equalsIgnoreCase(sortBy)) {
            return SEASON_TABLE_ELO_COMPARATOR;
        }
        if (Season.CupConfig.SORT_BY_POINTS.equalsIgnoreCase(sortBy)) {
            return SEASON_TABLE_POINTS_COMPARATOR;
        }
        return SEASON_TABLE_PERFORMANCE_COMPARATOR;
    }

    private static void processMatchSide(
            Map<String, SeasonTableEntryDTO> statsMap,
            Match match,
            boolean isHome,
            Map<String, Player> playersMap,
            Map<String, Map<String, BigDecimal>> eloByMatch,
            Map<String, BigDecimal> currentEloMap,
            int globalMatchIndex,
            boolean includeSnapshots
    ) {
        var currentSide = isHome ? match.getHomeSide() : match.getAwaySide();
        var opponentSide = isHome ? match.getAwaySide() : match.getHomeSide();
        if (currentSide == null || opponentSide == null || currentSide.getPlayers() == null) {
            return;
        }

        int points = 0;
        int win = 0, draw = 0, loss = 0;

        if (currentSide.getGoals() > opponentSide.getGoals()) {
            points = 3;
            win = 1;
        } else if (currentSide.getGoals() == opponentSide.getGoals()) {
            points = 1;
            draw = 1;
        } else {
            loss = 1;
        }

        boolean individualEligible = StatsCutoffConstants.isIndividualStatsEligible(match.getCreatedAt());
        boolean ownGoalsEligible = StatsCutoffConstants.isOwnGoalsStatsEligible(match.getCreatedAt());

        for (var player : currentSide.getPlayers()) {
            String pId = player.getPlayerId();
            if (pId == null) continue;

            statsMap.computeIfAbsent(pId, id -> {
                SeasonTableEntryDTO dto = new SeasonTableEntryDTO();
                dto.setPlayerId(id);
                Player p = playersMap != null ? playersMap.get(id) : null;
                dto.setAlias(p != null ? p.getAlias() : "Nieznany");
                dto.setImageUrl(p != null ? p.getImageUrl() : null);
                dto.setWinRatio(BigDecimal.ZERO);
                return dto;
            });

            SeasonTableEntryDTO s = statsMap.get(pId);

            s.setMatchesPlayed(s.getMatchesPlayed() + 1);
            s.setPoints(s.getPoints() + points);
            s.setWins(s.getWins() + win);
            s.setDraws(s.getDraws() + draw);
            s.setLosses(s.getLosses() + loss);
            s.setGoalsScored(s.getGoalsScored() + currentSide.getGoals());
            s.setGoalsLost(s.getGoalsLost() + opponentSide.getGoals());
            if (individualEligible) {
                s.setMatchesSinceIndividualStats(s.getMatchesSinceIndividualStats() + 1);
                s.setIndividualGoals(s.getIndividualGoals() + player.getGoals());
                s.setYellowCards(s.getYellowCards() + player.getYellowCards());
                s.setRedCards(s.getRedCards() + player.getRedCards());
                s.setAssists(s.getAssists() + player.getAssists());
            }
            if (ownGoalsEligible) {
                s.setMatchesSinceOwnGoalsStats(s.getMatchesSinceOwnGoalsStats() + 1);
                s.setOwnGoals(s.getOwnGoals() + player.getOwnGoals());
            }

            if (s.getMatchesPlayed() > 0) {
                BigDecimal ratio = BigDecimal.valueOf(s.getPoints())
                        .divide(BigDecimal.valueOf(s.getMatchesPlayed()), 2, RoundingMode.HALF_UP);
                s.setWinRatio(ratio);
            }

            if (includeSnapshots && currentEloMap != null && eloByMatch != null) {
                BigDecimal eloAfter = currentEloMap.getOrDefault(pId, BigDecimal.valueOf(1000));
                if (eloByMatch.containsKey(match.getId()) && eloByMatch.get(match.getId()).containsKey(pId)) {
                    eloAfter = eloByMatch.get(match.getId()).get(pId);
                    currentEloMap.put(pId, eloAfter);
                }

                SeasonTableEntryDTO.PlayerMatchSnapshot snap = new SeasonTableEntryDTO.PlayerMatchSnapshot(
                        match.getMatchweek(),
                        globalMatchIndex,
                        s.getPoints(),
                        s.getWinRatio(),
                        eloAfter
                );
                s.getHistory().add(snap);
            }
        }
    }

    @Cacheable(value = "leagueIdBySeason", key = "#seasonId")
    public String getLeagueIdBySeason(String seasonId) {
        log.debug("⚠️ [CACHE MISS] Pobieram id ligi dla sezonu: {}", seasonId);
        LeagueIdProjection projection = seasonRepository.findLeagueIdById(seasonId);
        return projection != null ? projection.getLeagueId() : null;
    }

    @Cacheable(value = "seasonById", key = "#seasonId")
    public Season getSeasonById(String seasonId) {
        return seasonRepository.findById(seasonId)
                .orElseThrow(() -> new IllegalArgumentException("There is no season with id: " + seasonId));
    }

    @Cacheable(value = "seasonByCode", key = "#seasonCode")
    public Season getBySeasonCode(String seasonCode) {
        return seasonRepository.findByLiveCode(seasonCode)
                .orElseThrow(() -> new IllegalArgumentException("Cannot find season by code " + seasonCode));
    }

    public Optional<String> findSeasonCodeBySeasonId(String seasonId) {
        return seasonRepository.findById(seasonId).map(Season::getLiveCode);
    }

    public String generateUniqueLiveCode() {
        while (true) {
            StringBuilder sb = new StringBuilder(8);
            for (int i = 0; i < 8; i++) {
                sb.append(ALPHANUMERIC.charAt(secureRandom.nextInt(ALPHANUMERIC.length())));
            }
            String code = sb.toString();
            if (seasonRepository.findByLiveCode(code).isEmpty()) {
                return code;
            }
        }
    }

    private String normalizeMatchmakingMode(String rawMode) {
        if (rawMode == null || rawMode.isBlank()) {
            return Season.MATCHMAKING_FAIR_MIX;
        }
        String upper = rawMode.trim().toUpperCase(Locale.ROOT);
        if (Season.MATCHMAKING_SEASON_RESET.equals(upper)
                || Season.MATCHMAKING_ROTATION_ONLY.equals(upper)
                || Season.MATCHMAKING_BALANCED_ELO.equals(upper)) {
            return upper;
        }
        return Season.MATCHMAKING_FAIR_MIX;
    }

    private String normalizeCompetitionType(String rawType) {
        if (Season.COMPETITION_TYPE_CUP.equalsIgnoreCase(rawType)) {
            return Season.COMPETITION_TYPE_CUP;
        }
        return Season.COMPETITION_TYPE_SEASON;
    }

    private Season.CupConfig normalizeCupConfig(Season.CupConfig raw) {
        Season.CupConfig cfg = new Season.CupConfig();
        LeagueMatchFormat defaultFormat = LeagueMatchFormat.DEFAULT;
        if (raw == null) {
            cfg.setMatchFormat(defaultFormat);
            cfg.setPlayerFormat(defaultFormat.name());
            cfg.setEloEnabled(true);
            cfg.setPlayerTableEnabled(true);
            return cfg;
        }
        cfg.setPresetId(InputSanitizer.trimBounded(raw.getPresetId(), "Preset pucharu", 40, false));
        String bracketMode = Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(raw.getBracketMode())
                ? Season.CupConfig.BRACKET_MODE_PARTICIPANTS
                : Season.CupConfig.BRACKET_MODE_CLUB_TEAMS;
        boolean participantsMode = Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equals(bracketMode);
        LeagueMatchFormat effectiveFormat = raw.getMatchFormat() != null ? raw.getMatchFormat() : defaultFormat;
        cfg.setBracketMode(bracketMode);
        cfg.setMatchFormat(effectiveFormat);
        cfg.setPlayerFormat(effectiveFormat.name());
        cfg.setStageStructure(normalizeStageStructure(raw.getStageStructure()));
        String pairing = raw.getBracketPairingMethod();
        if (Season.CupConfig.BRACKET_PAIRING_RANDOM.equalsIgnoreCase(pairing)) {
            cfg.setBracketPairingMethod(Season.CupConfig.BRACKET_PAIRING_RANDOM);
        } else if (Season.CupConfig.BRACKET_PAIRING_MANUAL.equalsIgnoreCase(pairing)) {
            cfg.setBracketPairingMethod(Season.CupConfig.BRACKET_PAIRING_MANUAL);
        } else {
            cfg.setBracketPairingMethod(Season.CupConfig.BRACKET_PAIRING_CLASSIC);
        }
        int targetSize = raw.getKnockoutTargetSize() != null ? raw.getKnockoutTargetSize() : 16;
        cfg.setKnockoutTargetSize(normalizeKnockoutSize(targetSize));
        int rawSwissRounds = raw.getSwissRounds() != null ? raw.getSwissRounds() : 8;
        cfg.setSwissRounds(Math.clamp(rawSwissRounds, 1, 30));
        cfg.setThirdPlaceMatch(raw.isThirdPlaceMatch());
        cfg.setTwoLeggedKnockout(raw.isTwoLeggedKnockout());
        cfg.setSingleMatchFinal(raw.isSingleMatchFinal());
        cfg.setGroupTieBreaker(Season.CupConfig.TIE_BREAKER_FIFA_GD_FIRST.equalsIgnoreCase(raw.getGroupTieBreaker())
                ? Season.CupConfig.TIE_BREAKER_FIFA_GD_FIRST
                : Season.CupConfig.TIE_BREAKER_UEFA_H2H_FIRST);
        cfg.setCrossGroupRankingMethod(Season.CupConfig.CROSS_GROUP_PPG.equalsIgnoreCase(raw.getCrossGroupRankingMethod())
                ? Season.CupConfig.CROSS_GROUP_PPG
                : Season.CupConfig.CROSS_GROUP_UEFA_DROP_LAST);
        cfg.setEloEnabled(true);
        cfg.setPlayerTableEnabled(!participantsMode);
        cfg.setPlayerTableSortBy(normalizePlayerTableSortBy(raw.getPlayerTableSortBy()));
        int normalizedPotCount = raw.getPotCount() != null ? Math.clamp(raw.getPotCount(), 2, 8) : 4;
        cfg.setPotCount(normalizedPotCount);
        Map<String, Integer> normalizedPots = new LinkedHashMap<>();
        if (raw.getPotByEntryId() != null) {
            for (Map.Entry<String, Integer> e : raw.getPotByEntryId().entrySet()) {
                if (e.getKey() == null || e.getKey().isBlank() || e.getValue() == null) continue;
                int pot = e.getValue();
                if (pot >= 1 && pot <= normalizedPotCount) {
                    normalizedPots.put(e.getKey(), pot);
                }
            }
        }
        cfg.setPotByEntryId(normalizedPots);
        cfg.setDrawStatus(normalizeDrawStatus(raw.getDrawStatus()));
        if (Season.CupConfig.DRAW_STATUS_PENDING.equals(cfg.getDrawStatus())) {
            cfg.setDrawnPots(new ArrayList<>());
            cfg.setDrawnEntryIds(new ArrayList<>());
            cfg.setLastDrawEvent(null);
        } else {
            List<Integer> normalizedDrawnPots = raw.getDrawnPots() == null ? new ArrayList<>() : raw.getDrawnPots().stream()
                    .filter(Objects::nonNull)
                    .filter(p -> p >= 1 && p <= normalizedPotCount)
                    .distinct()
                    .collect(Collectors.toCollection(ArrayList::new));
            cfg.setDrawnPots(normalizedDrawnPots);
            List<String> normalizedDrawnIds = raw.getDrawnEntryIds() == null ? new ArrayList<>() : raw.getDrawnEntryIds().stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .distinct()
                    .collect(Collectors.toCollection(ArrayList::new));
            cfg.setDrawnEntryIds(normalizedDrawnIds);
            cfg.setLastDrawEvent(raw.getLastDrawEvent());
        }

        List<Season.CupGroupConfig> normalizedGroups = new ArrayList<>();
        if (raw.getCupGroups() != null) {
            int groupIdx = 1;
            for (Season.CupGroupConfig g : raw.getCupGroups()) {
                if (g == null) continue;
                Season.CupGroupConfig ng = new Season.CupGroupConfig();
                String gId = InputSanitizer.trimBounded(g.getGroupId(), "ID grupy", 40, false);
                if (gId == null || gId.isBlank()) {
                    gId = "G" + groupIdx;
                }
                ng.setGroupId(gId);
                String gName = InputSanitizer.trimBounded(g.getName(), "Nazwa grupy", 80, false);
                ng.setName(gName != null && !gName.isBlank() ? gName : "Grupa " + gId);
                int maxSize = g.getMaxSize() != null ? Math.clamp(g.getMaxSize(), 3, 128) : 4;
                List<Season.CupEntry> normalizedGroupEntries = normalizeCupEntries(g.getEntries());
                ng.setMaxSize(Math.max(maxSize, normalizedGroupEntries.size()));
                ng.setEntries(normalizedGroupEntries);
                normalizedGroups.add(ng);
                groupIdx++;
            }
        }
        cfg.setCupGroups(normalizedGroups);
        cfg.setEntries(normalizeCupEntries(raw.getEntries()));
        cfg.setCupBracketSlots(normalizeBracketSlots(raw.getCupBracketSlots()));
        validateCupQualificationConfig(cfg);
        return cfg;
    }

    private void validateCupQualificationConfig(Season.CupConfig cfg) {
        String stage = cfg.getStageStructure();
        int targetSize = cfg.getKnockoutTargetSize() != null ? cfg.getKnockoutTargetSize() : 16;

        if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            List<Season.CupGroupConfig> groups = cfg.getCupGroups() != null ? cfg.getCupGroups() : List.of();
            if (groups.isEmpty()) {
                throw new IllegalArgumentException("Faza grupowa wymaga zdefiniowania co najmniej jednej grupy.");
            }
            int groupCount = groups.size();
            int totalParticipants = 0;
            int minGroupSize = Integer.MAX_VALUE;
            for (Season.CupGroupConfig g : groups) {
                int size = g.getMaxSize() != null ? g.getMaxSize() : 0;
                if (size < 3) {
                    throw new IllegalArgumentException(
                            "Każda grupa musi liczyć co najmniej 3 uczestników (dla 2 drużyn wybierz czystą drabinkę)."
                    );
                }
                totalParticipants += size;
                if (size < minGroupSize) {
                    minGroupSize = size;
                }
            }

            if (targetSize > totalParticipants) {
                throw new IllegalArgumentException(
                        "Rozmiar drabinki (" + targetSize + ") nie może przekraczać liczby uczestników (" + totalParticipants + ")."
                );
            }

            int direct = targetSize / groupCount;
            int remaining = targetSize - direct * groupCount;

            if (direct > minGroupSize) {
                throw new IllegalArgumentException(
                        "Liczba bezpośrednich awansów z grupy (" + direct + ") nie może przekraczać rozmiaru najmniejszej grupy (" + minGroupSize + ")."
                );
            }
            if (remaining > groupCount) {
                throw new IllegalArgumentException(
                        "Liczba dodatkowych miejsc awansujących (" + remaining + ") nie może przekraczać liczby grup (" + groupCount + ")."
                );
            }
            if (remaining > 0) {
                long eligibleCrossGroups = groups.stream()
                        .filter(g -> g.getMaxSize() != null && g.getMaxSize() >= direct + 1)
                        .count();
                if (eligibleCrossGroups < remaining) {
                    throw new IllegalArgumentException(
                            "Za mało grup ma co najmniej " + (direct + 1)
                                    + " uczestników, aby wyłonić " + remaining + " dodatkowych awansujących."
                    );
                }
            }
        } else if (Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            List<Season.CupGroupConfig> groups = cfg.getCupGroups() != null ? cfg.getCupGroups() : List.of();
            int totalParticipants = groups.stream()
                    .mapToInt(g -> g.getMaxSize() != null ? g.getMaxSize() : 0)
                    .sum();
            if (totalParticipants > 0 && targetSize > totalParticipants) {
                throw new IllegalArgumentException(
                        "Rozmiar drabinki (" + targetSize + ") nie może przekraczać liczby uczestników (" + totalParticipants + ")."
                );
            }
            int rounds = cfg.getSwissRounds() != null ? cfg.getSwissRounds() : 8;
            if (totalParticipants >= 2 && rounds >= totalParticipants) {
                throw new IllegalArgumentException(
                        "Liczba kolejek w fazie ligowej Swiss (" + rounds + ") musi być mniejsza niż liczba uczestników (" + totalParticipants + ")."
                );
            }
        }
    }

    private List<Season.CupEntry> normalizeCupEntries(List<Season.CupEntry> rawEntries) {
        List<Season.CupEntry> list = new ArrayList<>();
        if (rawEntries == null) {
            return list;
        }
        for (Season.CupEntry e : rawEntries) {
            if (e == null) continue;
            Season.CupEntry ne = new Season.CupEntry();
            String eId = InputSanitizer.trimBounded(e.getEntryId(), "ID uczestnika", 80, false);
            ne.setEntryId(eId != null && !eId.isBlank() ? eId : UUID.randomUUID().toString());
            ne.setTeamId(InputSanitizer.trimBounded(e.getTeamId(), "ID drużyny", 80, false));
            ne.setDisplayName(InputSanitizer.trimBounded(e.getDisplayName(), "Nazwa uczestnika", 120, false));
            List<String> pIds = e.getPlayerIds() == null ? new ArrayList<>() : e.getPlayerIds().stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .distinct()
                    .collect(Collectors.toCollection(ArrayList::new));
            ne.setPlayerIds(pIds);
            ne.setSeed(e.getSeed() != null ? Math.clamp(e.getSeed(), 1, 999) : null);
            ne.setGroupOrder(e.getGroupOrder() != null ? Math.clamp(e.getGroupOrder(), 0, 999) : null);
            list.add(ne);
        }
        return list;
    }

    private List<Season.CupBracketSlot> normalizeBracketSlots(List<Season.CupBracketSlot> rawSlots) {
        List<Season.CupBracketSlot> list = new ArrayList<>();
        if (rawSlots == null) {
            return list;
        }
        for (Season.CupBracketSlot s : rawSlots) {
            if (s == null) continue;
            Season.CupBracketSlot ns = new Season.CupBracketSlot();
            String sId = InputSanitizer.trimBounded(s.getSlotId(), "ID slotu", 80, false);
            ns.setSlotId(sId != null && !sId.isBlank() ? sId : UUID.randomUUID().toString());
            ns.setRound(InputSanitizer.trimBounded(s.getRound(), "Runda", 40, false));
            ns.setSlotIndex(Math.max(0, s.getSlotIndex()));
            ns.setHomeEntryId(InputSanitizer.trimBounded(s.getHomeEntryId(), "Home entry", 80, false));
            ns.setAwayEntryId(InputSanitizer.trimBounded(s.getAwayEntryId(), "Away entry", 80, false));
            ns.setHomeTeamId(InputSanitizer.trimBounded(s.getHomeTeamId(), "Home team", 80, false));
            ns.setAwayTeamId(InputSanitizer.trimBounded(s.getAwayTeamId(), "Away team", 80, false));
            ns.setHomeName(InputSanitizer.trimBounded(s.getHomeName(), "Home name", 120, false));
            ns.setAwayName(InputSanitizer.trimBounded(s.getAwayName(), "Away name", 120, false));
            ns.setHomePlayerIds(s.getHomePlayerIds() == null ? new ArrayList<>() : new ArrayList<>(s.getHomePlayerIds()));
            ns.setAwayPlayerIds(s.getAwayPlayerIds() == null ? new ArrayList<>() : new ArrayList<>(s.getAwayPlayerIds()));
            ns.setHomeBye(s.isHomeBye());
            ns.setAwayBye(s.isAwayBye());
            ns.setWalkover(s.isWalkover());
            ns.setWalkoverReason(InputSanitizer.trimBounded(s.getWalkoverReason(), "Powód walkowera", 30, false));
            ns.setWalkoverNote(InputSanitizer.trimBounded(s.getWalkoverNote(), "Notatka walkowera", 200, false));
            ns.setWinnerEntryId(InputSanitizer.trimBounded(s.getWinnerEntryId(), "Winner entry", 80, false));
            ns.setTieId(InputSanitizer.trimBounded(s.getTieId(), "Tie ID", 80, false));
            ns.setNextSlotId(InputSanitizer.trimBounded(s.getNextSlotId(), "Next slot ID", 80, false));
            ns.setNextSlotSide(InputSanitizer.trimBounded(s.getNextSlotSide(), "Next slot side", 10, false));
            ns.setPlayedSeq(s.getPlayedSeq());
            list.add(ns);
        }
        return list;
    }

    private String normalizeStageStructure(String raw) {
        if (raw == null || raw.isBlank()) return Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (Season.CupConfig.STAGE_BRACKET_ONLY.equals(upper)
                || Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equals(upper)
                || Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equals(upper)) {
            return upper;
        }
        return Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
    }

    private int normalizeKnockoutSize(int size) {
        if (size <= 2) return 2;
        if (size <= 4) return 4;
        if (size <= 8) return 8;
        if (size <= 16) return 16;
        return 32;
    }

    private String normalizeDrawStatus(String raw) {
        if (Season.CupConfig.DRAW_STATUS_PENDING.equalsIgnoreCase(raw)) {
            return Season.CupConfig.DRAW_STATUS_PENDING;
        }
        if (Season.CupConfig.DRAW_STATUS_IN_PROGRESS.equalsIgnoreCase(raw)) {
            return Season.CupConfig.DRAW_STATUS_IN_PROGRESS;
        }
        return Season.CupConfig.DRAW_STATUS_COMPLETED;
    }

    private String normalizePlayerTableSortBy(String raw) {
        if (raw == null || raw.isBlank()) return Season.CupConfig.SORT_BY_ELO;
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (Season.CupConfig.SORT_BY_WIN_RATIO.equals(upper) || Season.CupConfig.SORT_BY_POINTS.equals(upper)) {
            return upper;
        }
        return Season.CupConfig.SORT_BY_ELO;
    }

    private String normalizeSeasonTableSortBy(String raw) {
        if (raw == null || raw.isBlank()) return Season.CupConfig.SORT_BY_WIN_RATIO;
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (Season.CupConfig.SORT_BY_POINTS.equals(upper) || Season.CupConfig.SORT_BY_ELO.equals(upper)) {
            return upper;
        }
        return Season.CupConfig.SORT_BY_WIN_RATIO;
    }

    private boolean haveCupRulesChanged(
            Season.CupConfig prev,
            Season.CupConfig next,
            boolean prevUniqueTeams,
            boolean nextUniqueTeams,
            Integer prevMinMatches,
            Integer nextMinMatches
    ) {
        if (prevUniqueTeams != nextUniqueTeams || !Objects.equals(prevMinMatches, nextMinMatches)) {
            return true;
        }
        if (prev == null) {
            return true;
        }
        return !Objects.equals(prev.getBracketMode(), next.getBracketMode())
                || !Objects.equals(prev.getMatchFormat(), next.getMatchFormat())
                || !Objects.equals(prev.getPlayerFormat(), next.getPlayerFormat())
                || !Objects.equals(prev.getStageStructure(), next.getStageStructure())
                || !Objects.equals(prev.getBracketPairingMethod(), next.getBracketPairingMethod())
                || !Objects.equals(prev.getKnockoutTargetSize(), next.getKnockoutTargetSize())
                || !Objects.equals(prev.getSwissRounds(), next.getSwissRounds())
                || prev.isThirdPlaceMatch() != next.isThirdPlaceMatch()
                || prev.isTwoLeggedKnockout() != next.isTwoLeggedKnockout()
                || prev.isSingleMatchFinal() != next.isSingleMatchFinal()
                || !Objects.equals(prev.getGroupTieBreaker(), next.getGroupTieBreaker())
                || !Objects.equals(prev.getCrossGroupRankingMethod(), next.getCrossGroupRankingMethod())
                || prev.isEloEnabled() != next.isEloEnabled()
                || prev.isPlayerTableEnabled() != next.isPlayerTableEnabled()
                || !Objects.equals(prev.getPlayerTableSortBy(), next.getPlayerTableSortBy())
                || !Objects.equals(prev.getDrawStatus(), next.getDrawStatus())
                || !Objects.equals(prev.getPotCount(), next.getPotCount())
                || !Objects.equals(prev.getPotByEntryId(), next.getPotByEntryId())
                || !Objects.equals(prev.getCupGroups(), next.getCupGroups())
                || !Objects.equals(prev.getEntries(), next.getEntries());
    }

    private void notifyLeagueCupRulesChanged(League league, Season cup) {
        try {
            if (league == null || cup == null || notificationService == null) {
                return;
            }
            Set<String> leaguePlayerIds = new LinkedHashSet<>(league.getRosterPlayerIdsSafe());
            if (playerRepository != null) {
                playerRepository.findByLeagueId(league.getId()).stream()
                        .map(Player::getId)
                        .filter(Objects::nonNull)
                        .forEach(leaguePlayerIds::add);
            }
            for (Match m : matchRepository.findBySeasonId(cup.getId())) {
                if (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null) {
                    m.getHomeSide().getPlayers().forEach(ps -> {
                        if (ps.getPlayerId() != null) leaguePlayerIds.add(ps.getPlayerId());
                    });
                }
                if (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null) {
                    m.getAwaySide().getPlayers().forEach(ps -> {
                        if (ps.getPlayerId() != null) leaguePlayerIds.add(ps.getPlayerId());
                    });
                }
            }

            Set<String> recipientUserIds = new LinkedHashSet<>();
            if (league.getOwnerId() != null && !league.getOwnerId().isBlank()) {
                recipientUserIds.add(league.getOwnerId());
            }
            if (!leaguePlayerIds.isEmpty() && playerRepository != null) {
                for (Player p : playerRepository.findAllById(leaguePlayerIds)) {
                    if (p.getUserId() != null && !p.getUserId().isBlank()) {
                        recipientUserIds.add(p.getUserId());
                    }
                }
            }

            if (recipientUserIds.isEmpty()) {
                return;
            }

            String leagueName = league.getName() != null ? league.getName() : "Liga";
            String title = "🏆 Zmiana zasad pucharu — " + cup.getName();
            String message = "Zmieniono zasady trwającego pucharu \"" + cup.getName() + "\" w lidze " + leagueName + ".";
            String link = "/season/" + cup.getId();

            for (String uid : recipientUserIds) {
                notificationService.createAndPush(
                        uid,
                        AppNotification.TYPE_CUP_RULES_CHANGED,
                        title,
                        message,
                        league.getId(),
                        cup.getId(),
                        link
                );
            }
        } catch (Exception ex) {
            log.warn("Nie udało się wysłać powiadomień o zmianie zasad pucharu {}: {}", cup.getId(), ex.getMessage());
        }
    }


    public Set<String> getParticipatingSeasonIds(String leagueId, Collection<Season> leagueSeasons, AppUser user) {
        return resolvePlayerId(user)
                .filter(ignored -> leagueId != null && !leagueId.isBlank())
                .map(playerId -> {
                    Set<String> result = new HashSet<>(findMatchSeasonIdsForPlayer(leagueId, playerId));
                    Optional.ofNullable(leagueSeasons)
                            .orElseGet(() -> seasonRepository.findByLeagueId(leagueId))
                            .stream()
                            .filter(s -> s.getId() != null && !result.contains(s.getId()) && isPlayerInCupConfig(s, playerId))
                            .map(Season::getId)
                            .forEach(result::add);
                    return Collections.unmodifiableSet(result);
                })
                .orElseGet(Set::of);
    }

    public boolean isUserParticipating(Season season, AppUser user) {
        return Optional.ofNullable(season)
                .map(Season::getId)
                .flatMap(seasonId -> resolvePlayerId(user)
                        .map(playerId -> isPlayerInCupConfig(season, playerId) || hasPlayerPlayedInSeason(seasonId, playerId)))
                .orElse(false);
    }

    private Optional<String> resolvePlayerId(AppUser user) {
        return Optional.ofNullable(user)
                .map(AppUser::getId)
                .flatMap(playerRepository::findFirstByUserId)
                .map(Player::getId);
    }

    private Collection<String> findMatchSeasonIdsForPlayer(String leagueId, String playerId) {
        return Optional.ofNullable(mongoTemplate)
                .map(mt -> mt.findDistinct(playerInLeagueQuery(leagueId, playerId), "seasonId", Match.class, String.class))
                .orElseGet(() -> matchRepository.findByLeagueIdAndPlayerInvolvement(leagueId, playerId).stream()
                        .map(Match::getSeasonId)
                        .filter(id -> id != null && !id.isBlank())
                        .toList());
    }

    private boolean hasPlayerPlayedInSeason(String seasonId, String playerId) {
        return Optional.ofNullable(mongoTemplate)
                .map(mt -> mt.exists(playerInSeasonQuery(seasonId, playerId), Match.class))
                .orElseGet(() -> matchRepository.findBySeasonId(seasonId).stream()
                        .anyMatch(m -> isPlayerInMatch(m, playerId)));
    }

    private Query playerInLeagueQuery(String leagueId, String playerId) {
        return new Query(new Criteria().andOperator(
                Criteria.where("leagueId").is(leagueId),
                playerInvolvementCriteria(playerId)
        ));
    }

    private Query playerInSeasonQuery(String seasonId, String playerId) {
        return new Query(new Criteria().andOperator(
                Criteria.where("seasonId").is(seasonId),
                playerInvolvementCriteria(playerId)
        ));
    }

    private Criteria playerInvolvementCriteria(String playerId) {
        return new Criteria().orOperator(
                Criteria.where("homeSide.players.playerId").is(playerId),
                Criteria.where("awaySide.players.playerId").is(playerId)
        );
    }

    private boolean isPlayerInCupConfig(Season season, String playerId) {
        return Optional.ofNullable(season)
                .filter(Season::isCup)
                .map(Season::getCupConfig)
                .map(cfg -> Stream.concat(
                                        Optional.ofNullable(cfg.getEntries()).stream().flatMap(Collection::stream),
                                        Optional.ofNullable(cfg.getCupGroups()).stream().flatMap(Collection::stream)
                                                .map(Season.CupGroupConfig::getEntries)
                                                .filter(Objects::nonNull)
                                                .flatMap(Collection::stream)
                                )
                                .map(Season.CupEntry::getPlayerIds)
                                .anyMatch(ids -> containsPlayer(ids, playerId))
                                || Optional.ofNullable(cfg.getCupBracketSlots()).stream().flatMap(Collection::stream)
                                .anyMatch(slot -> containsPlayer(slot.getHomePlayerIds(), playerId)
                                        || containsPlayer(slot.getAwayPlayerIds(), playerId))
                )
                .orElse(false);
    }

    private boolean isPlayerInMatch(Match match, String playerId) {
        return Optional.ofNullable(match)
                .map(m -> sideHasPlayer(m.getHomeSide(), playerId) || sideHasPlayer(m.getAwaySide(), playerId))
                .orElse(false);
    }

    private boolean sideHasPlayer(Match.MatchSide side, String playerId) {
        return Optional.ofNullable(side)
                .map(Match.MatchSide::getPlayers)
                .stream()
                .flatMap(Collection::stream)
                .anyMatch(p -> playerId.equals(p.getPlayerId()));
    }

    private boolean containsPlayer(Collection<String> ids, String playerId) {
        return ids != null && ids.contains(playerId);
    }
}
