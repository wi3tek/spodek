package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.LeagueIdProjection;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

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
    private final LeagueAccessService accessService;
    private final LimitsProperties limitsProperties;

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

    public List<Season> getSeasonsByLeague(String leagueId) {
        accessService.assertCanViewLeague(leagueId);
        List<Season> seasons = seasonRepository.findByLeagueId(leagueId);

        for (Season s : seasons) {
            if (!Season.STATUS_FINISHED.equalsIgnoreCase(s.getStatus()) && s.getLastMatchAt() == null) {
                matchRepository.findFirstBySeasonIdOrderByUpdatedAtDescCreatedAtDesc(s.getId())
                        .map(m -> m.getUpdatedAt() != null ? m.getUpdatedAt() : m.getCreatedAt())
                        .ifPresent(s::setLastMatchAt);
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
        season.setName(InputSanitizer.trimBounded(season.getName(), "Nazwa sezonu", 80, true));
        season.setImage(InputSanitizer.normalizeHttpUrl(season.getImage(), "URL tła sezonu", 1024));
        season.setLogoUrl(InputSanitizer.normalizeHttpUrl(season.getLogoUrl(), "URL loga sezonu", 1024));
        season.setMatchmakingMode(normalizeMatchmakingMode(season.getMatchmakingMode()));
        season.setMinPlayerMatchAmount(season.getMinPlayerMatchAmount() == null ? 0 : Math.clamp(season.getMinPlayerMatchAmount(), 0, 200));
        if (season.getEditorUserIds() != null) {
            season.setEditorUserIds(normalizeAndValidateEditors(season.getEditorUserIds(), ownerPlan, planLimits.maxEditorsPerSeason()));
        }

        season.setStartDate(LocalDateTime.now());
        season.setLiveCode(generateUniqueLiveCode());

        return seasonRepository.save(season);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#id"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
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

                    existing.setName(InputSanitizer.trimBounded(season.getName(), "Nazwa sezonu", 80, true));
                    existing.setUniqueTeams(season.isUniqueTeams());
                    existing.setMinPlayerMatchAmount(season.getMinPlayerMatchAmount() == null ? 0 : Math.clamp(season.getMinPlayerMatchAmount(), 0, 200));
                    existing.setImage(InputSanitizer.normalizeHttpUrl(season.getImage(), "URL tła sezonu", 1024));
                    existing.setStatus(normalizedStatus);
                    existing.setLogoUrl(InputSanitizer.normalizeHttpUrl(season.getLogoUrl(), "URL loga sezonu", 1024));
                    if (season.getMatchmakingMode() != null) {
                        existing.setMatchmakingMode(normalizeMatchmakingMode(season.getMatchmakingMode()));
                    }
                    if (season.getEditorUserIds() != null) {
                        existing.setEditorUserIds(normalizeAndValidateEditors(season.getEditorUserIds(), ownerPlan, planLimits.maxEditorsPerSeason()));
                    }

                    if ("FINISHED".equalsIgnoreCase(season.getStatus())
                            && (transitioningToFinished || season.getEndDate() == null)) {
                        existing.setEndDate(resolveSeasonEndDate(id));
                    } else {
                        existing.setEndDate(season.getEndDate());
                    }

                    return seasonRepository.save(existing);
                })
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu"));
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = "leagueIdBySeason", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse", "stats", "teamStats", "playerProfileStats" }, allEntries = true)
    })
    public void deleteSeason(String seasonId) {
        Season existing = accessService.getSeasonOrThrow(seasonId);
        accessService.assertCanManageLeague(existing.getLeagueId());

        if (matchRepository.existsBySeasonId(seasonId)) {
            throw new IllegalStateException("Nie można usunąć sezonu, ponieważ zawiera rozegrane mecze.");
        }

        matchweekRepository.deleteBySeasonId(seasonId);
        seasonRepository.delete(existing);
        log.info("🗑️ Usunięto pusty sezon {} z ligi {}", seasonId, existing.getLeagueId());
    }

    private Set<String> normalizeAndValidateEditors(Set<String> rawEditorIds, String ownerPlan, int maxEditors) {
        Set<String> cleaned = rawEditorIds.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isBlank())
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

    public List<SeasonTableEntryDTO> getSeasonTable(String seasonId) {
        List<Match> matches = matchRepository.findBySeasonId(seasonId).stream()
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        if (matches.isEmpty()) {
            return Collections.emptyList();
        }

        Season season = seasonRepository.findById(seasonId).orElse(null);
        int minMatchesRequired = resolveMinMatchesRequired(season);
        boolean seasonFinished = season != null && Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus());

        String leagueId = matches.get(0).getLeagueId();
        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);

        List<PlayerRatingHistory> eloHist = leagueId != null
                ? ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc(leagueId)
                : Collections.emptyList();

        Map<String, Map<String, BigDecimal>> eloByMatch = new HashMap<>();
        Map<String, PlayerRatingHistory> latestRatingByPlayer = new HashMap<>();

        for (PlayerRatingHistory rh : eloHist) {
            if (rh.getMatchId() != null) {
                eloByMatch.computeIfAbsent(rh.getMatchId(), k -> new HashMap<>())
                        .put(rh.getPlayerId(), rh.getRatingAfter());
            }
            if (rh.getPlayerId() != null) {
                latestRatingByPlayer.put(rh.getPlayerId(), rh);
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

        for (SeasonTableEntryDTO entry : statsMap.values()) {
            PlayerRatingHistory latestRating = latestRatingByPlayer.get(entry.getPlayerId());

            if (latestRating != null) {
                entry.setCurrentElo(latestRating.getRatingAfter());
                entry.setEloDifference(latestRating.getRatingDifference());
            } else {
                entry.setCurrentElo(BigDecimal.valueOf(1000));
                entry.setEloDifference(BigDecimal.ZERO);
            }
            entry.setGoalDifference(entry.getGoalsScored() - entry.getGoalsLost());
        }

        return rankAndSortSeasonTable(statsMap.values(), minMatchesRequired, seasonFinished);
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
        }

        return rankAndSortSeasonTable(statsMap.values(), minMatchesRequired, seasonFinished);
    }

    public static List<SeasonTableEntryDTO> rankAndSortSeasonTable(
            Collection<SeasonTableEntryDTO> entries,
            int minMatchesRequired,
            boolean seasonFinished
    ) {
        if (entries == null || entries.isEmpty()) {
            return Collections.emptyList();
        }
        int effectiveMin = Math.max(0, minMatchesRequired);
        for (SeasonTableEntryDTO entry : entries) {
            entry.setQualified(effectiveMin <= 0 || entry.getMatchesPlayed() >= effectiveMin);
        }

        Comparator<SeasonTableEntryDTO> comparator = seasonFinished && effectiveMin > 0
                ? Comparator.comparing(SeasonTableEntryDTO::isQualified).reversed()
                        .thenComparing(SEASON_TABLE_PERFORMANCE_COMPARATOR)
                : SEASON_TABLE_PERFORMANCE_COMPARATOR;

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
            s.setYellowCards(s.getYellowCards() + player.getYellowCards());
            s.setRedCards(s.getRedCards() + player.getRedCards());
            s.setAssists(s.getAssists() + player.getAssists());
            s.setOwnGoals(s.getOwnGoals() + player.getOwnGoals());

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
}
