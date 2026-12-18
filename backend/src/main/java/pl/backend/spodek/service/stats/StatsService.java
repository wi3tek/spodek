package pl.backend.spodek.service.stats;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.FunFact;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.dto.StatsDto;
import pl.backend.spodek.dto.TeamShieldDto;
import pl.backend.spodek.model.*;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.AdminService;
import pl.backend.spodek.service.LeagueTeamAliasService;
import pl.backend.spodek.service.MatchService;
import pl.backend.spodek.service.SeasonService;
import pl.backend.spodek.service.stats.model.MatchTracker;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class StatsService {

    private final MatchRepository matchRepository;
    private final MatchweekRepository matchweekRepository;
    private final AdminService adminService;
    private final PlayerRatingHistoryRepository ratingHistoryRepository;
    private final FunFactFactory funFactFactory;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final LeagueAccessService accessService;

    public StatsDto.Response generateFullStats(String leagueId, String seasonId, String scope) {
        return generateFullStats(leagueId, seasonId, scope, "ALL", "ALL");
    }

    public StatsDto.Response generateFullStats(String leagueId, String seasonId, String scope, String competitionType) {
        return generateFullStats(leagueId, seasonId, scope, competitionType, "ALL");
    }

    @Cacheable(
            value = "stats",
            key = "#leagueId.concat('-').concat(#seasonId != null ? #seasonId : 'none').concat('-').concat(#scope).concat('-').concat(#competitionType != null ? #competitionType : 'ALL').concat('-').concat(#matchFormat != null ? #matchFormat : 'ALL')"
    )
    public StatsDto.Response generateFullStats(
            String leagueId,
            String seasonId,
            String scope,
            String competitionType,
            String matchFormat
    ) {
        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(leagueId);

        String normalizedCompetitionType = normalizeCompetitionType(competitionType);
        String normalizedMatchFormat = normalizeMatchFormatFilter(matchFormat);

        List<Season> leagueSeasons = seasonRepository.findByLeagueId(leagueId);
        Map<String, Season> seasonsById = leagueSeasons.stream()
                .filter(s -> s.getId() != null)
                .collect(Collectors.toMap(Season::getId, s -> s, (a, b) -> a));

        Set<String> allowedSeasonIds = leagueSeasons.stream()
                .filter(s -> matchesCompetitionType(s, normalizedCompetitionType))
                .map(Season::getId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());

        List<Match> leagueMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                .filter(Match::isFinished)
                .toList();

        String effectiveSeasonId = resolveEffectiveSeasonIdForCompetitionType(
                seasonId, normalizedCompetitionType, leagueSeasons, seasonsById
        );

        Season targetSeason = (effectiveSeasonId != null && !effectiveSeasonId.isBlank())
                ? seasonsById.get(effectiveSeasonId)
                : null;
        String targetFormat = !"ALL".equals(normalizedMatchFormat)
                ? normalizedMatchFormat
                : (targetSeason != null
                ? targetSeason.getEffectiveMatchFormat().name()
                : LeagueMatchFormat.DEFAULT.name());

        List<PlayerRatingHistory> ratingHistory = ratingHistoryRepository.findByLeagueIdOrderByLastMatchAtAsc(leagueId).stream()
                .filter(rh -> targetFormat.equals(rh.getEffectiveMatchFormat()))
                .toList();

        List<Match> seasonMatches = (effectiveSeasonId != null && !effectiveSeasonId.isBlank())
                ? matchRepository.findBySeasonIdAndFinished(effectiveSeasonId, true).stream()
                .filter(Match::isFinished)
                .filter(m -> "ALL".equals(normalizedCompetitionType) || allowedSeasonIds.contains(m.getSeasonId()))
                .filter(m -> "ALL".equals(normalizedMatchFormat) || normalizedMatchFormat.equals(resolveMatchFormat(m, seasonsById)))
                .toList()
                : List.of();

        List<Match> scopedLeagueMatches = leagueMatches.stream()
                .filter(m -> "ALL".equals(normalizedCompetitionType)
                        || (m.getSeasonId() != null && allowedSeasonIds.contains(m.getSeasonId())))
                .filter(m -> "ALL".equals(normalizedMatchFormat)
                        || normalizedMatchFormat.equals(resolveMatchFormat(m, seasonsById)))
                .toList();

        List<Match> targetMatches = "ALL_TIME".equalsIgnoreCase(scope) ? scopedLeagueMatches : seasonMatches;

        Set<String> activePlayerIds = extractActivePlayerIds(
                "ALL_TIME".equalsIgnoreCase(scope)
                        && "ALL".equals(normalizedCompetitionType)
                        && "ALL".equals(normalizedMatchFormat)
                        && !seasonMatches.isEmpty()
                        ? seasonMatches
                        : targetMatches
        );

        return buildScopeStats(
                targetMatches,
                playersMap,
                teamsMap,
                leagueAliases,
                ratingHistory,
                activePlayerIds,
                !"ALL".equals(normalizedCompetitionType)
        );
    }

    private String normalizeMatchFormatFilter(String matchFormat) {
        if (LeagueMatchFormat.ONE_VS_ONE.name().equalsIgnoreCase(matchFormat) || "1V1".equalsIgnoreCase(matchFormat)) {
            return LeagueMatchFormat.ONE_VS_ONE.name();
        }
        if (LeagueMatchFormat.TWO_VS_TWO.name().equalsIgnoreCase(matchFormat) || "2V2".equalsIgnoreCase(matchFormat)) {
            return LeagueMatchFormat.TWO_VS_TWO.name();
        }
        return "ALL";
    }

    private String resolveMatchFormat(Match match, Map<String, Season> seasonsById) {
        if (match != null && match.getSeasonId() != null && seasonsById != null && seasonsById.containsKey(match.getSeasonId())) {
            return seasonsById.get(match.getSeasonId()).getEffectiveMatchFormat().name();
        }
        int homeCount = (match != null && match.getHomeSide() != null && match.getHomeSide().getPlayers() != null)
                ? match.getHomeSide().getPlayers().size() : 0;
        int awayCount = (match != null && match.getAwaySide() != null && match.getAwaySide().getPlayers() != null)
                ? match.getAwaySide().getPlayers().size() : 0;
        return (homeCount == 1 && awayCount == 1)
                ? LeagueMatchFormat.ONE_VS_ONE.name()
                : LeagueMatchFormat.TWO_VS_TWO.name();
    }

    private String normalizeCompetitionType(String competitionType) {
        if (Season.COMPETITION_TYPE_CUP.equalsIgnoreCase(competitionType)) {
            return Season.COMPETITION_TYPE_CUP;
        }
        if (Season.COMPETITION_TYPE_SEASON.equalsIgnoreCase(competitionType)) {
            return Season.COMPETITION_TYPE_SEASON;
        }
        return "ALL";
    }

    private boolean matchesCompetitionType(Season season, String normalizedCompetitionType) {
        if (season == null) {
            return false;
        }
        if ("ALL".equals(normalizedCompetitionType)) {
            return true;
        }
        return normalizedCompetitionType.equalsIgnoreCase(season.getEffectiveCompetitionType());
    }

    private String resolveEffectiveSeasonIdForCompetitionType(
            String requestedSeasonId,
            String normalizedCompetitionType,
            List<Season> leagueSeasons,
            Map<String, Season> seasonsById
    ) {
        if ("ALL".equals(normalizedCompetitionType)) {
            return requestedSeasonId;
        }
        if (requestedSeasonId != null && !requestedSeasonId.isBlank()) {
            Season requested = seasonsById.get(requestedSeasonId);
            if (requested != null && matchesCompetitionType(requested, normalizedCompetitionType)) {
                return requestedSeasonId;
            }
        }
        return leagueSeasons.stream()
                .filter(s -> matchesCompetitionType(s, normalizedCompetitionType))
                .sorted(Comparator
                        .comparing((Season s) -> !Season.STATUS_FINISHED.equalsIgnoreCase(s.getStatus())).reversed()
                        .thenComparing(Season::getLastMatchAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Season::getStartDate, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(Season::getId)
                .findFirst()
                .orElse(null);
    }

    private Set<String> extractActivePlayerIds(List<Match> matches) {
        return matches.stream()
                .filter(Match::isFinished)
                .flatMap(m -> Stream.concat(
                        (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null ? m.getHomeSide().getPlayers() : List.<Match.PlayerStats>of()).stream(),
                        (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null ? m.getAwaySide().getPlayers() : List.<Match.PlayerStats>of()).stream()
                ))
                .map(Match.PlayerStats::getPlayerId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
    }

    private static final NavigableSet<Integer> DUO_MATCH_THRESHOLDS =
            Collections.unmodifiableNavigableSet(new TreeSet<>(List.of(10, 25, 50, 100, 200)));
    private static final NavigableSet<Integer> DUO_WIN_THRESHOLDS =
            Collections.unmodifiableNavigableSet(new TreeSet<>(List.of(10, 25, 50, 100)));
    private static final NavigableSet<Integer> DUO_GOAL_THRESHOLDS =
            Collections.unmodifiableNavigableSet(new TreeSet<>(List.of(25, 50, 100, 250, 500)));

    @Cacheable(value = "stats", key = "'milestones-v2-' + #leagueId + '-' + (#seasonId != null && !#seasonId.isBlank() ? #seasonId : 'all') + '-' + T(java.time.LocalDate).now().toString()")
    public StatsDto.LeagueMilestonesResponse generateLeagueMilestones(String leagueId, String seasonId) {
        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        boolean filterSeason = seasonId != null && !seasonId.isBlank();
        Season season = filterSeason ? seasonRepository.findById(seasonId).orElse(null) : null;
        boolean seasonFinished = season != null && Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus());

        if (seasonFinished) {
            Season.MilestonesSnapshot snapshot = season.getMilestonesSnapshot();
            if (snapshot == null) {
                snapshot = buildSeasonMilestonesSnapshot(leagueId, seasonId, playersMap);
                season.setMilestonesSnapshot(snapshot);
                seasonRepository.save(season);
            }
            return toFinishedSeasonResponse(snapshot, playersMap);
        }

        List<Match> finishedMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true);
        List<Match> sortedMatches = finishedMatches.stream()
                .filter(Match::isFinished)
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Match::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        LocalDate today = LocalDate.now();
        Set<String> presentTodaySet = resolvePresentTodayPlayerIds(leagueId, seasonId, sortedMatches, playersMap, today);

        if (sortedMatches.isEmpty()) {
            return new StatsDto.LeagueMilestonesResponse(
                    List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.copyOf(presentTodaySet), List.of(), false
            );
        }

        Set<String> seasonPlayerIds = new LinkedHashSet<>();
        if (filterSeason) {
            for (Match m : sortedMatches) {
                if (!seasonId.equals(m.getSeasonId())) {
                    continue;
                }
                collectPlayerIdsFromSide(m.getHomeSide(), seasonPlayerIds);
                collectPlayerIdsFromSide(m.getAwaySide(), seasonPlayerIds);
            }
        }

        MilestoneTimelineResult timeline = computeMilestoneTimeline(sortedMatches, filterSeason ? seasonId : null, playersMap);

        List<StatsDto.UpcomingMilestone> allCandidates = new ArrayList<>();
        List<StatsDto.ActiveStreak> activeStreaks = new ArrayList<>();
        List<StatsDto.LeagueAnniversary> anniversaries = new ArrayList<>();

        for (Map.Entry<String, MilestonePlayerState> entry : timeline.states.entrySet()) {
            String playerId = entry.getKey();
            Player player = playersMap.get(playerId);
            if (player == null) {
                continue;
            }
            MilestonePlayerState st = entry.getValue();
            String alias = player.getAlias() != null ? player.getAlias() : "Nieznany";
            String imageUrl = player.getImageUrl();

            addUpcomingIfEligible(StatsDto.MilestoneCategory.MATCHES, st.matches, playerId, alias, imageUrl, allCandidates);
            addUpcomingIfEligible(StatsDto.MilestoneCategory.WINS, st.wins, playerId, alias, imageUrl, allCandidates);
            addUpcomingIfEligible(StatsDto.MilestoneCategory.GOALS, st.goals, playerId, alias, imageUrl, allCandidates);
            addUpcomingIfEligible(StatsDto.MilestoneCategory.ASSISTS, st.assists, playerId, alias, imageUrl, allCandidates);

            if (st.curWin >= 3) {
                activeStreaks.add(new StatsDto.ActiveStreak(playerId, alias, imageUrl, StatsDto.StreakType.WIN, st.curWin, st.lastMatchAt));
            }
            if (st.curUnbeaten >= 5) {
                activeStreaks.add(new StatsDto.ActiveStreak(playerId, alias, imageUrl, StatsDto.StreakType.UNBEATEN, st.curUnbeaten, st.lastMatchAt));
            }
            if (st.curScoring >= 3) {
                activeStreaks.add(new StatsDto.ActiveStreak(playerId, alias, imageUrl, StatsDto.StreakType.SCORING, st.curScoring, st.lastMatchAt));
            }

            if (st.firstMatchAt != null) {
                LocalDate firstDate = st.firstMatchAt.toLocalDate();
                for (int y = today.getYear() - 1; y <= today.getYear() + 1; y++) {
                    int years = y - firstDate.getYear();
                    if (years < 1) {
                        continue;
                    }
                    LocalDate annDate = firstDate.withYear(y);
                    long diff = ChronoUnit.DAYS.between(today, annDate);
                    if (Math.abs(diff) <= 14) {
                        anniversaries.add(new StatsDto.LeagueAnniversary(
                                playerId, alias, imageUrl, years, firstDate, annDate, (int) diff, st.matches
                        ));
                        break;
                    }
                }
            }
        }

        Comparator<StatsDto.UpcomingMilestone> upcomingComparator = Comparator
                .comparingInt(StatsDto.UpcomingMilestone::remaining)
                .thenComparing(Comparator.comparingDouble(StatsDto.UpcomingMilestone::progressPercent).reversed())
                .thenComparing(Comparator.comparingInt(StatsDto.UpcomingMilestone::nextThreshold).reversed())
                .thenComparing(StatsDto.UpcomingMilestone::playerAlias, String.CASE_INSENSITIVE_ORDER);

        List<StatsDto.UpcomingMilestone> upcoming = selectUpcomingWithPresentUnion(
                allCandidates,
                u -> u.remaining() <= 3 || (u.nextThreshold() >= 50 && u.remaining() <= 5) || u.progressPercent() >= 90.0,
                u -> u.progressPercent() >= 50.0,
                u -> presentTodaySet.contains(u.playerId()),
                upcomingComparator
        );

        List<StatsDto.UpcomingDuoMilestone> allDuoCandidates = new ArrayList<>();
        for (Map.Entry<DuoKey, MilestoneDuoState> entry : timeline.duoStates.entrySet()) {
            DuoKey key = entry.getKey();
            Player p1 = playersMap.get(key.playerOneId());
            Player p2 = playersMap.get(key.playerTwoId());
            if (p1 == null || p2 == null) {
                continue;
            }
            OrderedDuoPair pair = orderDuoPair(p1, p2);
            MilestoneDuoState st = entry.getValue();
            addUpcomingDuoIfEligible(StatsDto.DuoMilestoneCategory.MATCHES, st.matches, DUO_MATCH_THRESHOLDS, pair, allDuoCandidates);
            addUpcomingDuoIfEligible(StatsDto.DuoMilestoneCategory.WINS, st.wins, DUO_WIN_THRESHOLDS, pair, allDuoCandidates);
            addUpcomingDuoIfEligible(StatsDto.DuoMilestoneCategory.TEAM_GOALS, st.teamGoals, DUO_GOAL_THRESHOLDS, pair, allDuoCandidates);
        }

        Comparator<StatsDto.UpcomingDuoMilestone> upcomingDuoComparator = Comparator
                .comparingInt(StatsDto.UpcomingDuoMilestone::remaining)
                .thenComparing(Comparator.comparingDouble(StatsDto.UpcomingDuoMilestone::progressPercent).reversed())
                .thenComparing(Comparator.comparingInt(StatsDto.UpcomingDuoMilestone::nextThreshold).reversed())
                .thenComparing(StatsDto.UpcomingDuoMilestone::playerOneAlias, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(StatsDto.UpcomingDuoMilestone::playerTwoAlias, String.CASE_INSENSITIVE_ORDER);

        List<StatsDto.UpcomingDuoMilestone> upcomingDuos = selectUpcomingWithPresentUnion(
                allDuoCandidates,
                d -> d.category() == StatsDto.DuoMilestoneCategory.TEAM_GOALS
                        ? (d.remaining() <= 5 || (d.nextThreshold() >= 100 && d.remaining() <= 10) || d.progressPercent() >= 88.0)
                        : (d.remaining() <= 3 || (d.nextThreshold() >= 50 && d.remaining() <= 5) || d.progressPercent() >= 90.0),
                d -> d.progressPercent() >= 50.0,
                d -> presentTodaySet.contains(d.playerOneId()) && presentTodaySet.contains(d.playerTwoId()),
                upcomingDuoComparator
        );

        activeStreaks.sort(
                Comparator.comparingInt(StatsDto.ActiveStreak::count).reversed()
                        .thenComparing(StatsDto.ActiveStreak::lastMatchAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(StatsDto.ActiveStreak::playerAlias, String.CASE_INSENSITIVE_ORDER)
        );

        anniversaries.sort(
                Comparator.comparingInt((StatsDto.LeagueAnniversary a) -> Math.abs(a.daysOffset()))
                        .thenComparing(Comparator.comparingInt(StatsDto.LeagueAnniversary::years).reversed())
                        .thenComparing(StatsDto.LeagueAnniversary::playerAlias, String.CASE_INSENSITIVE_ORDER)
        );

        List<StatsDto.SeasonComeback> comebacks = computeSeasonComebacks(
                sortedMatches,
                filterSeason ? seasonId : null,
                seasonPlayerIds,
                presentTodaySet,
                playersMap,
                today
        );

        return new StatsDto.LeagueMilestonesResponse(
                upcoming,
                timeline.achievedInSeason,
                activeStreaks,
                anniversaries,
                upcomingDuos,
                timeline.achievedDuos,
                timeline.debutants,
                comebacks,
                List.copyOf(presentTodaySet),
                List.copyOf(seasonPlayerIds),
                false
        );
    }

    private void collectPlayerIdsFromSide(Match.MatchSide side, Set<String> out) {
        if (side == null || side.getPlayers() == null) {
            return;
        }
        for (Match.PlayerStats ps : side.getPlayers()) {
            String playerId = ps.getPlayerId();
            if (playerId != null && !playerId.isBlank()) {
                out.add(playerId);
            }
        }
    }

    public Season.MilestonesSnapshot buildSeasonMilestonesSnapshot(String leagueId, String seasonId) {
        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        return buildSeasonMilestonesSnapshot(leagueId, seasonId, playersMap);
    }

    private Season.MilestonesSnapshot buildSeasonMilestonesSnapshot(
            String leagueId,
            String seasonId,
            Map<String, Player> playersMap
    ) {
        List<Match> finishedMatches = leagueId == null
                ? List.of()
                : matchRepository.findByLeagueIdAndFinished(leagueId, true);
        List<Match> sortedMatches = finishedMatches.stream()
                .filter(Match::isFinished)
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Match::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        MilestoneTimelineResult timeline = computeMilestoneTimeline(sortedMatches, seasonId, playersMap);
        Season.MilestonesSnapshot snapshot = new Season.MilestonesSnapshot();
        snapshot.setGeneratedAt(LocalDateTime.now());
        snapshot.setAchievedInSeason(new ArrayList<>(timeline.achievedInSeason));
        snapshot.setAchievedDuos(new ArrayList<>(timeline.achievedDuos));
        snapshot.setDebutants(new ArrayList<>(timeline.debutants));
        return snapshot;
    }

    private StatsDto.LeagueMilestonesResponse toFinishedSeasonResponse(
            Season.MilestonesSnapshot snapshot,
            Map<String, Player> playersMap
    ) {
        List<StatsDto.AchievedMilestone> achieved = (snapshot.getAchievedInSeason() == null ? List.<StatsDto.AchievedMilestone>of() : snapshot.getAchievedInSeason())
                .stream()
                .map(a -> {
                    Player p = playersMap.get(a.playerId());
                    if (p == null) return a;
                    String alias = p.getAlias() != null ? p.getAlias() : a.playerAlias();
                    return new StatsDto.AchievedMilestone(a.playerId(), alias, p.getImageUrl(), a.category(), a.threshold(), a.achievedAt(), a.matchId());
                })
                .toList();

        List<StatsDto.AchievedDuoMilestone> achievedDuos = (snapshot.getAchievedDuos() == null ? List.<StatsDto.AchievedDuoMilestone>of() : snapshot.getAchievedDuos())
                .stream()
                .map(d -> {
                    Player p1 = playersMap.get(d.playerOneId());
                    Player p2 = playersMap.get(d.playerTwoId());
                    String a1 = p1 != null && p1.getAlias() != null ? p1.getAlias() : d.playerOneAlias();
                    String i1 = p1 != null ? p1.getImageUrl() : d.playerOneImageUrl();
                    String a2 = p2 != null && p2.getAlias() != null ? p2.getAlias() : d.playerTwoAlias();
                    String i2 = p2 != null ? p2.getImageUrl() : d.playerTwoImageUrl();
                    return new StatsDto.AchievedDuoMilestone(d.playerOneId(), a1, i1, d.playerTwoId(), a2, i2, d.category(), d.threshold(), d.achievedAt(), d.matchId());
                })
                .toList();

        List<StatsDto.SeasonDebutant> debutants = (snapshot.getDebutants() == null ? List.<StatsDto.SeasonDebutant>of() : snapshot.getDebutants())
                .stream()
                .map(deb -> {
                    Player p = playersMap.get(deb.playerId());
                    if (p == null) return deb;
                    String alias = p.getAlias() != null ? p.getAlias() : deb.playerAlias();
                    return new StatsDto.SeasonDebutant(deb.playerId(), alias, p.getImageUrl(), deb.debutAt(), deb.matchId());
                })
                .toList();

        return new StatsDto.LeagueMilestonesResponse(
                List.of(),
                achieved,
                List.of(),
                List.of(),
                List.of(),
                achievedDuos,
                debutants,
                List.of(),
                List.of(),
                List.of(),
                true
        );
    }

    private List<StatsDto.SeasonComeback> computeSeasonComebacks(
            List<Match> sortedMatches,
            String targetSeasonId,
            Set<String> seasonPlayerIds,
            Set<String> presentTodaySet,
            Map<String, Player> playersMap,
            LocalDate today
    ) {
        boolean filterSeason = targetSeasonId != null && !targetSeasonId.isBlank();
        Map<String, List<Integer>> matchIndicesByPlayer = new HashMap<>();
        for (int i = 0; i < sortedMatches.size(); i++) {
            Match m = sortedMatches.get(i);
            Set<String> matchPlayers = new HashSet<>();
            collectPlayerIdsFromSide(m.getHomeSide(), matchPlayers);
            collectPlayerIdsFromSide(m.getAwaySide(), matchPlayers);
            for (String pid : matchPlayers) {
                matchIndicesByPlayer.computeIfAbsent(pid, k -> new ArrayList<>()).add(i);
            }
        }

        Set<String> candidates = new LinkedHashSet<>();
        if (filterSeason) {
            candidates.addAll(seasonPlayerIds);
            candidates.addAll(presentTodaySet);
        } else {
            candidates.addAll(matchIndicesByPlayer.keySet());
            candidates.addAll(presentTodaySet);
        }

        List<StatsDto.SeasonComeback> comebacks = new ArrayList<>();
        for (String playerId : candidates) {
            Player player = playersMap.get(playerId);
            if (player == null) {
                continue;
            }
            List<Integer> indices = matchIndicesByPlayer.get(playerId);
            if (indices == null || indices.isEmpty()) {
                continue;
            }
            String alias = player.getAlias() != null ? player.getAlias() : "Nieznany";
            String imageUrl = player.getImageUrl();

            if (presentTodaySet.contains(playerId)) {
                int lastIdx = indices.getLast();
                LocalDateTime lastAt = sortedMatches.get(lastIdx).getCreatedAt();
                if (lastAt != null && lastIdx < sortedMatches.size() - 1) {
                    LocalDate lastDate = lastAt.toLocalDate();
                    long gap = ChronoUnit.DAYS.between(lastDate, today);
                    if (gap > 60) {
                        comebacks.add(new StatsDto.SeasonComeback(
                                playerId, alias, imageUrl, (int) gap, lastDate, today, true
                        ));
                        continue;
                    }
                }
            }

            StatsDto.SeasonComeback bestInSeason = null;
            for (int j = 1; j < indices.size(); j++) {
                int prevIdx = indices.get(j - 1);
                int currIdx = indices.get(j);
                if (currIdx - prevIdx <= 1) {
                    continue;
                }
                Match currMatch = sortedMatches.get(currIdx);
                if (filterSeason && !targetSeasonId.equals(currMatch.getSeasonId())) {
                    continue;
                }
                LocalDateTime prevAt = sortedMatches.get(prevIdx).getCreatedAt();
                LocalDateTime currAt = currMatch.getCreatedAt();
                if (prevAt == null || currAt == null) {
                    continue;
                }
                LocalDate prevDate = prevAt.toLocalDate();
                LocalDate currDate = currAt.toLocalDate();
                long gap = ChronoUnit.DAYS.between(prevDate, currDate);
                if (gap > 60 && (bestInSeason == null || gap >= bestInSeason.gapDays())) {
                    bestInSeason = new StatsDto.SeasonComeback(
                            playerId, alias, imageUrl, (int) gap, prevDate, currDate, false
                    );
                }
            }
            if (bestInSeason != null) {
                comebacks.add(bestInSeason);
            }
        }

        comebacks.sort(
                Comparator.comparingInt(StatsDto.SeasonComeback::gapDays).reversed()
                        .thenComparing(StatsDto.SeasonComeback::playerAlias, String.CASE_INSENSITIVE_ORDER)
        );
        return comebacks;
    }

    private Set<String> resolvePresentTodayPlayerIds(
            String leagueId,
            String seasonId,
            List<Match> sortedFinishedMatches,
            Map<String, Player> playersMap,
            LocalDate today
    ) {
        Set<String> presentSet = new LinkedHashSet<>();

        for (Match m : sortedFinishedMatches) {
            if (m.getCreatedAt() != null && m.getCreatedAt().toLocalDate().equals(today)) {
                collectMatchPlayerIdsInto(m, playersMap, presentSet);
            }
        }

        if (seasonId != null && !seasonId.isBlank()) {
            List<Match> ongoingMatches = matchRepository.findBySeasonIdAndFinished(seasonId, false);
            for (Match m : ongoingMatches) {
                if (m.getCreatedAt() == null || m.getCreatedAt().toLocalDate().equals(today)) {
                    collectMatchPlayerIdsInto(m, playersMap, presentSet);
                }
            }

            matchweekRepository.findBySeasonId(seasonId).stream()
                    .filter(mw -> !mw.isFinished())
                    .max(Comparator.comparingInt(Matchweek::getMatchweek))
                    .ifPresent(mw -> {
                        if (mw.getPresentPlayerIds() != null) {
                            for (String pid : mw.getPresentPlayerIds()) {
                                if (pid != null && !pid.isBlank() && (playersMap.isEmpty() || playersMap.containsKey(pid))) {
                                    presentSet.add(pid);
                                }
                            }
                        }
                    });
        }

        return presentSet;
    }

    private void collectMatchPlayerIdsInto(Match match, Map<String, Player> playersMap, Set<String> out) {
        if (match == null) return;
        collectSidePlayerIdsInto(match.getHomeSide(), playersMap, out);
        collectSidePlayerIdsInto(match.getAwaySide(), playersMap, out);
    }

    private void collectSidePlayerIdsInto(Match.MatchSide side, Map<String, Player> playersMap, Set<String> out) {
        if (side == null || side.getPlayers() == null) return;
        for (Match.PlayerStats ps : side.getPlayers()) {
            String pid = ps.getPlayerId();
            if (pid != null && !pid.isBlank() && (playersMap.isEmpty() || playersMap.containsKey(pid))) {
                out.add(pid);
            }
        }
    }

    private <T> List<T> selectUpcomingWithPresentUnion(
            List<T> allCandidates,
            java.util.function.Predicate<T> primaryFilter,
            java.util.function.Predicate<T> fallbackFilter,
            java.util.function.Predicate<T> presentFilter,
            Comparator<T> comparator
    ) {
        List<T> matching = allCandidates.stream()
                .filter(primaryFilter)
                .sorted(comparator)
                .toList();
        int cap = 20;
        if (matching.isEmpty()) {
            matching = allCandidates.stream()
                    .filter(fallbackFilter)
                    .sorted(comparator)
                    .toList();
            cap = 8;
        }
        Set<T> merged = new LinkedHashSet<>();
        matching.stream().limit(cap).forEach(merged::add);
        matching.stream().filter(presentFilter).limit(cap).forEach(merged::add);
        return merged.stream().sorted(comparator).toList();
    }

    private MilestoneTimelineResult computeMilestoneTimeline(
            List<Match> sortedMatches,
            String targetSeasonId,
            Map<String, Player> playersMap
    ) {
        Map<String, MilestonePlayerState> states = new LinkedHashMap<>();
        Map<DuoKey, MilestoneDuoState> duoStates = new LinkedHashMap<>();
        List<StatsDto.AchievedMilestone> achievedInSeason = new ArrayList<>();
        List<StatsDto.AchievedDuoMilestone> achievedDuos = new ArrayList<>();
        boolean filterSeason = targetSeasonId != null && !targetSeasonId.isBlank();

        for (Match m : sortedMatches) {
            if (!m.isFinished()) {
                continue;
            }
            boolean inTargetSeason = filterSeason && targetSeasonId.equals(m.getSeasonId());
            int homeGoals = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int awayGoals = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

            processMilestoneSide(m.getHomeSide(), homeGoals > awayGoals, homeGoals == awayGoals, m, inTargetSeason, playersMap, states, achievedInSeason);
            processMilestoneSide(m.getAwaySide(), awayGoals > homeGoals, homeGoals == awayGoals, m, inTargetSeason, playersMap, states, achievedInSeason);

            processDuoSide(m.getHomeSide(), homeGoals > awayGoals, m, inTargetSeason, playersMap, duoStates, achievedDuos);
            processDuoSide(m.getAwaySide(), awayGoals > homeGoals, m, inTargetSeason, playersMap, duoStates, achievedDuos);
        }

        achievedInSeason.sort(
                Comparator.comparing(StatsDto.AchievedMilestone::achievedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Comparator.comparingInt(StatsDto.AchievedMilestone::threshold).reversed())
                        .thenComparing(StatsDto.AchievedMilestone::playerAlias, String.CASE_INSENSITIVE_ORDER)
        );

        achievedDuos.sort(
                Comparator.comparing(StatsDto.AchievedDuoMilestone::achievedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Comparator.comparingInt(StatsDto.AchievedDuoMilestone::threshold).reversed())
                        .thenComparing(StatsDto.AchievedDuoMilestone::playerOneAlias, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(StatsDto.AchievedDuoMilestone::playerTwoAlias, String.CASE_INSENSITIVE_ORDER)
        );

        List<StatsDto.SeasonDebutant> debutants = new ArrayList<>();
        if (filterSeason) {
            for (Map.Entry<String, MilestonePlayerState> entry : states.entrySet()) {
                MilestonePlayerState st = entry.getValue();
                if (!targetSeasonId.equals(st.firstSeasonId)) {
                    continue;
                }
                String playerId = entry.getKey();
                Player player = playersMap.get(playerId);
                String alias = player != null && player.getAlias() != null ? player.getAlias() : "Nieznany";
                String imageUrl = player != null ? player.getImageUrl() : null;
                debutants.add(new StatsDto.SeasonDebutant(
                        playerId, alias, imageUrl, st.firstMatchAt, st.firstMatchId
                ));
            }
            debutants.sort(
                    Comparator.comparing(StatsDto.SeasonDebutant::debutAt, Comparator.nullsLast(Comparator.reverseOrder()))
                            .thenComparing(StatsDto.SeasonDebutant::playerAlias, String.CASE_INSENSITIVE_ORDER)
            );
        }

        return new MilestoneTimelineResult(states, duoStates, achievedInSeason, achievedDuos, debutants);
    }

    private void processMilestoneSide(
            Match.MatchSide side,
            boolean isWin,
            boolean isDraw,
            Match match,
            boolean inTargetSeason,
            Map<String, Player> playersMap,
            Map<String, MilestonePlayerState> states,
            List<StatsDto.AchievedMilestone> achievedOut
    ) {
        if (side == null || side.getPlayers() == null) {
            return;
        }
        LocalDateTime matchAt = match.getCreatedAt();
        for (Match.PlayerStats ps : side.getPlayers()) {
            String playerId = ps.getPlayerId();
            if (playerId == null || playerId.isBlank()) {
                continue;
            }
            MilestonePlayerState st = states.computeIfAbsent(playerId, k -> new MilestonePlayerState());
            if (st.matches == 0) {
                st.firstSeasonId = match.getSeasonId();
                st.firstMatchId = match.getId();
                st.firstMatchAt = matchAt;
            }
            if (matchAt != null) {
                if (st.firstMatchAt == null) {
                    st.firstMatchAt = matchAt;
                }
                st.lastMatchAt = matchAt;
            }

            int beforeMatches = st.matches;
            int afterMatches = beforeMatches + 1;
            st.matches = afterMatches;

            int beforeWins = st.wins;
            int afterWins = beforeWins + (isWin ? 1 : 0);
            st.wins = afterWins;

            int beforeGoals = st.goals;
            int afterGoals = beforeGoals + ps.getGoals();
            st.goals = afterGoals;

            int beforeAssists = st.assists;
            int afterAssists = beforeAssists + ps.getAssists();
            st.assists = afterAssists;

            if (isWin) {
                st.curWin++;
                st.curUnbeaten++;
            } else if (isDraw) {
                st.curWin = 0;
                st.curUnbeaten++;
            } else {
                st.curWin = 0;
                st.curUnbeaten = 0;
            }
            st.curScoring = ps.getGoals() >= 1 ? st.curScoring + 1 : 0;

            if (inTargetSeason) {
                Player player = playersMap.get(playerId);
                String alias = player != null && player.getAlias() != null ? player.getAlias() : "Nieznany";
                String imageUrl = player != null ? player.getImageUrl() : null;
                collectCrossedMilestones(beforeMatches, afterMatches, StatsDto.MilestoneCategory.MATCHES, playerId, alias, imageUrl, matchAt, match.getId(), achievedOut);
                collectCrossedMilestones(beforeWins, afterWins, StatsDto.MilestoneCategory.WINS, playerId, alias, imageUrl, matchAt, match.getId(), achievedOut);
                collectCrossedMilestones(beforeGoals, afterGoals, StatsDto.MilestoneCategory.GOALS, playerId, alias, imageUrl, matchAt, match.getId(), achievedOut);
                collectCrossedMilestones(beforeAssists, afterAssists, StatsDto.MilestoneCategory.ASSISTS, playerId, alias, imageUrl, matchAt, match.getId(), achievedOut);
            }
        }
    }

    private void processDuoSide(
            Match.MatchSide side,
            boolean isWin,
            Match match,
            boolean inTargetSeason,
            Map<String, Player> playersMap,
            Map<DuoKey, MilestoneDuoState> duoStates,
            List<StatsDto.AchievedDuoMilestone> achievedDuosOut
    ) {
        if (side == null || side.getPlayers() == null || side.getPlayers().size() != 2) {
            return;
        }
        String rawA = side.getPlayers().get(0).getPlayerId();
        String rawB = side.getPlayers().get(1).getPlayerId();
        if (rawA == null || rawA.isBlank() || rawB == null || rawB.isBlank() || rawA.equals(rawB)) {
            return;
        }
        DuoKey key = DuoKey.of(rawA, rawB);
        MilestoneDuoState st = duoStates.computeIfAbsent(key, k -> new MilestoneDuoState());

        int beforeMatches = st.matches;
        int afterMatches = beforeMatches + 1;
        st.matches = afterMatches;

        int beforeWins = st.wins;
        int afterWins = beforeWins + (isWin ? 1 : 0);
        st.wins = afterWins;

        int beforeGoals = st.teamGoals;
        int afterGoals = beforeGoals + Math.max(0, side.getGoals());
        st.teamGoals = afterGoals;

        if (inTargetSeason) {
            OrderedDuoPair pair = orderDuoPair(key.playerOneId(), key.playerTwoId(), playersMap);
            LocalDateTime matchAt = match.getCreatedAt();
            collectCrossedDuoMilestones(beforeMatches, afterMatches, StatsDto.DuoMilestoneCategory.MATCHES, DUO_MATCH_THRESHOLDS, pair, matchAt, match.getId(), achievedDuosOut);
            collectCrossedDuoMilestones(beforeWins, afterWins, StatsDto.DuoMilestoneCategory.WINS, DUO_WIN_THRESHOLDS, pair, matchAt, match.getId(), achievedDuosOut);
            collectCrossedDuoMilestones(beforeGoals, afterGoals, StatsDto.DuoMilestoneCategory.TEAM_GOALS, DUO_GOAL_THRESHOLDS, pair, matchAt, match.getId(), achievedDuosOut);
        }
    }

    private void collectCrossedDuoMilestones(
            int before,
            int after,
            StatsDto.DuoMilestoneCategory category,
            NavigableSet<Integer> thresholds,
            OrderedDuoPair pair,
            LocalDateTime achievedAt,
            String matchId,
            List<StatsDto.AchievedDuoMilestone> out
    ) {
        if (after <= before) {
            return;
        }
        for (Integer threshold : thresholds) {
            if (before < threshold && after >= threshold) {
                out.add(new StatsDto.AchievedDuoMilestone(
                        pair.oneId, pair.oneAlias, pair.oneImageUrl,
                        pair.twoId, pair.twoAlias, pair.twoImageUrl,
                        category, threshold, achievedAt, matchId
                ));
            }
        }
    }

    private void addUpcomingDuoIfEligible(
            StatsDto.DuoMilestoneCategory category,
            int currentValue,
            NavigableSet<Integer> thresholds,
            OrderedDuoPair pair,
            List<StatsDto.UpcomingDuoMilestone> out
    ) {
        if (currentValue <= 0) {
            return;
        }
        Integer next = thresholds.higher(currentValue);
        if (next == null) {
            return;
        }
        int remaining = next - currentValue;
        double progress = BigDecimal.valueOf(currentValue * 100.0 / next)
                .setScale(1, RoundingMode.HALF_UP)
                .doubleValue();
        out.add(new StatsDto.UpcomingDuoMilestone(
                pair.oneId, pair.oneAlias, pair.oneImageUrl,
                pair.twoId, pair.twoAlias, pair.twoImageUrl,
                category, currentValue, next, remaining, progress
        ));
    }

    private OrderedDuoPair orderDuoPair(Player p1, Player p2) {
        String a1 = p1.getAlias() != null ? p1.getAlias() : "Nieznany";
        String a2 = p2.getAlias() != null ? p2.getAlias() : "Nieznany";
        int cmp = a1.compareToIgnoreCase(a2);
        if (cmp < 0 || (cmp == 0 && p1.getId().compareTo(p2.getId()) <= 0)) {
            return new OrderedDuoPair(p1.getId(), a1, p1.getImageUrl(), p2.getId(), a2, p2.getImageUrl());
        }
        return new OrderedDuoPair(p2.getId(), a2, p2.getImageUrl(), p1.getId(), a1, p1.getImageUrl());
    }

    private OrderedDuoPair orderDuoPair(String idA, String idB, Map<String, Player> playersMap) {
        Player pA = playersMap.get(idA);
        Player pB = playersMap.get(idB);
        String aA = pA != null && pA.getAlias() != null ? pA.getAlias() : "Nieznany";
        String imgA = pA != null ? pA.getImageUrl() : null;
        String aB = pB != null && pB.getAlias() != null ? pB.getAlias() : "Nieznany";
        String imgB = pB != null ? pB.getImageUrl() : null;
        int cmp = aA.compareToIgnoreCase(aB);
        if (cmp < 0 || (cmp == 0 && idA.compareTo(idB) <= 0)) {
            return new OrderedDuoPair(idA, aA, imgA, idB, aB, imgB);
        }
        return new OrderedDuoPair(idB, aB, imgB, idA, aA, imgA);
    }

    private void collectCrossedMilestones(
            int before,
            int after,
            StatsDto.MilestoneCategory category,
            String playerId,
            String alias,
            String imageUrl,
            LocalDateTime achievedAt,
            String matchId,
            List<StatsDto.AchievedMilestone> out
    ) {
        if (after <= before) {
            return;
        }
        for (Integer threshold : MatchService.MILESTONE_THRESHOLDS) {
            if (before < threshold && after >= threshold) {
                out.add(new StatsDto.AchievedMilestone(
                        playerId, alias, imageUrl, category, threshold, achievedAt, matchId
                ));
            }
        }
    }

    private void addUpcomingIfEligible(
            StatsDto.MilestoneCategory category,
            int currentValue,
            String playerId,
            String alias,
            String imageUrl,
            List<StatsDto.UpcomingMilestone> out
    ) {
        if (currentValue <= 0) {
            return;
        }
        Integer next = MatchService.MILESTONE_THRESHOLDS.higher(currentValue);
        if (next == null) {
            return;
        }
        int remaining = next - currentValue;
        double progress = BigDecimal.valueOf(currentValue * 100.0 / next)
                .setScale(1, RoundingMode.HALF_UP)
                .doubleValue();
        out.add(new StatsDto.UpcomingMilestone(
                playerId, alias, imageUrl, category, currentValue, next, remaining, progress
        ));
    }

    private record DuoKey(String playerOneId, String playerTwoId) {
        static DuoKey of(String a, String b) {
            return a.compareTo(b) <= 0 ? new DuoKey(a, b) : new DuoKey(b, a);
        }
    }

    private record OrderedDuoPair(
            String oneId,
            String oneAlias,
            String oneImageUrl,
            String twoId,
            String twoAlias,
            String twoImageUrl
    ) {}

    private record MilestoneTimelineResult(
            Map<String, MilestonePlayerState> states,
            Map<DuoKey, MilestoneDuoState> duoStates,
            List<StatsDto.AchievedMilestone> achievedInSeason,
            List<StatsDto.AchievedDuoMilestone> achievedDuos,
            List<StatsDto.SeasonDebutant> debutants
    ) {}

    private static class MilestoneDuoState {
        int matches;
        int wins;
        int teamGoals;
    }

    private static class MilestonePlayerState {
        int matches;
        int wins;
        int goals;
        int assists;
        int curWin;
        int curUnbeaten;
        int curScoring;
        String firstSeasonId;
        String firstMatchId;
        LocalDateTime firstMatchAt;
        LocalDateTime lastMatchAt;
    }

    public StatsDto.PlayerProfileStatsResponse generatePlayerProfileStats(String leagueId, String playerId) {
        return generatePlayerProfileStats(leagueId, playerId, null);
    }

    @Cacheable(value = "playerProfileStats", key = "#leagueId + '-' + #playerId + '-' + (#currentUser != null ? #currentUser.id : 'anon')")
    public StatsDto.PlayerProfileStatsResponse generatePlayerProfileStats(String leagueId, String playerId, AppUser currentUser) {
        Player player = adminService.getPlayersMapForLeague(leagueId).get(playerId);
        if (player == null) {
            throw new NoSuchElementException("Gracz nie istnieje: " + playerId);
        }

        List<Match> leagueMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        League league = leagueRepository.findById(leagueId).orElse(null);
        String leagueName = league != null ? league.getName() : null;

        boolean inLeagueMatches = leagueMatches.stream().anyMatch(m -> findPlayerInMatch(m, playerId) != null);
        if (!inLeagueMatches) {
            boolean inLeagueRoster = league != null && league.getRosterPlayerIdsSafe().contains(playerId);
            boolean isOwnProfile = currentUser != null && currentUser.getId() != null
                    && currentUser.getId().equals(player.getUserId());
            if (!inLeagueRoster && !isOwnProfile) {
                throw new AccessDeniedException("Gracz nie należy do tej ligi");
            }
        }

        List<PlayerRatingHistory> playerHist = ratingHistoryRepository.findByLeagueIdOrderByLastMatchAtAsc(leagueId).stream()
                .filter(r -> playerId.equals(r.getPlayerId()))
                .toList();
        List<PlayerRatingHistory> hist2v2 = playerHist.stream()
                .filter(r -> "TWO_VS_TWO".equals(r.getEffectiveMatchFormat()))
                .toList();
        List<PlayerRatingHistory> hist1v1 = playerHist.stream()
                .filter(r -> "ONE_VS_ONE".equals(r.getEffectiveMatchFormat()))
                .toList();
        BigDecimal currentElo2v2 = hist2v2.isEmpty()
                ? BigDecimal.valueOf(1000)
                : hist2v2.getLast().getRatingAfter();
        BigDecimal currentElo1v1 = hist1v1.isEmpty()
                ? BigDecimal.valueOf(1000)
                : hist1v1.getLast().getRatingAfter();
        int matchesInFormat2v2 = hist2v2.size();
        int matchesInFormat1v1 = hist1v1.size();
        boolean eloProvisional2v2 = matchesInFormat2v2 < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD;
        boolean eloProvisional1v1 = matchesInFormat1v1 < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD;

        Map<String, Season> leagueSeasonsById = seasonRepository.findByLeagueId(leagueId).stream()
                .filter(s -> s.getId() != null)
                .collect(Collectors.toMap(Season::getId, s -> s, (a, b) -> a));

        MatchMetricsSummary leagueSummary = computeMatchMetricsSummary(leagueMatches, playerId);
        Map<String, StatsDto.PlayerFormatBreakdown> leagueFormatStats = buildFormatStatsMap(leagueMatches, playerId, leagueSeasonsById);

        Map<String, League> visibleLeaguesMap = resolveVisibleLeaguesMap(currentUser);
        List<Match> globalMatches = matchRepository.findByPlayerInvolvement(playerId).stream()
                .filter(Match::isFinished)
                .filter(m -> m.getLeagueId() != null
                        && (leagueId.equals(m.getLeagueId()) || visibleLeaguesMap.containsKey(m.getLeagueId())))
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        MatchMetricsSummary globalSummary = globalMatches.isEmpty()
                ? leagueSummary
                : computeMatchMetricsSummary(globalMatches, playerId);
        Map<String, StatsDto.PlayerFormatBreakdown> globalFormatStats;
        if (globalMatches.isEmpty()) {
            globalFormatStats = leagueFormatStats;
        } else {
            Set<String> globalLeagueIds = globalMatches.stream()
                    .map(Match::getLeagueId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            Map<String, Season> globalSeasonsById = globalLeagueIds.isEmpty()
                    ? Map.of()
                    : seasonRepository.findByLeagueIdIn(globalLeagueIds).stream()
                    .filter(s -> s.getId() != null)
                    .collect(Collectors.toMap(Season::getId, s -> s, (a, b) -> a));
            globalFormatStats = buildFormatStatsMap(globalMatches, playerId, globalSeasonsById);
        }

        StatsDto.GlobalProfileStats globalStats = new StatsDto.GlobalProfileStats(
                globalSummary.matchesPlayed(),
                globalSummary.wins(),
                globalSummary.draws(),
                globalSummary.losses(),
                globalSummary.goals(),
                globalSummary.ownGoals(),
                globalSummary.assists(),
                globalSummary.yellowCards(),
                globalSummary.redCards(),
                globalSummary.hattricks(),
                globalSummary.winStreak(),
                globalSummary.unbeatenStreak(),
                globalSummary.drawStreak(),
                globalSummary.lossStreak(),
                globalSummary.cleanSheetStreak(),
                globalSummary.scoringStreak(),
                globalSummary.braceStreak(),
                globalSummary.matchesSinceIndividualStats(),
                globalSummary.matchesSinceOwnGoalsStats(),
                globalSummary.teamGoalsScored(),
                globalSummary.teamGoalsConceded(),
                globalSummary.cleanSheets(),
                computePerMatchRate(globalSummary.goals(), globalSummary.matchesSinceIndividualStats()),
                computePerMatchRate(globalSummary.assists(), globalSummary.matchesSinceIndividualStats()),
                computePerMatchRate(globalSummary.goals() + globalSummary.assists(), globalSummary.matchesSinceIndividualStats()),
                computePerMatchRate(globalSummary.ownGoals(), globalSummary.matchesSinceOwnGoalsStats()),
                computePerMatchRate(globalSummary.teamGoalsScored(), globalSummary.matchesPlayed()),
                computePerMatchRate(globalSummary.teamGoalsConceded(), globalSummary.matchesPlayed()),
                globalFormatStats
        );

        return new StatsDto.PlayerProfileStatsResponse(
                player.getId(),
                leagueId,
                leagueName,
                player.getAlias(),
                player.getImageUrl(),
                leagueSummary.matchesPlayed(),
                leagueSummary.wins(),
                leagueSummary.draws(),
                leagueSummary.losses(),
                leagueSummary.goals(),
                leagueSummary.ownGoals(),
                leagueSummary.assists(),
                leagueSummary.yellowCards(),
                leagueSummary.redCards(),
                leagueSummary.hattricks(),
                currentElo2v2,
                leagueSummary.lastMatchAt(),
                leagueSummary.lastWinAt(),
                leagueSummary.lastDrawAt(),
                leagueSummary.lastLossAt(),
                leagueSummary.lastGoalAt(),
                leagueSummary.lastAssistAt(),
                leagueSummary.lastHattrickAt(),
                leagueSummary.winStreak(),
                leagueSummary.unbeatenStreak(),
                leagueSummary.drawStreak(),
                leagueSummary.lossStreak(),
                leagueSummary.cleanSheetStreak(),
                leagueSummary.scoringStreak(),
                leagueSummary.braceStreak(),
                globalStats,
                currentElo2v2,
                currentElo1v1,
                matchesInFormat2v2,
                matchesInFormat1v1,
                eloProvisional2v2,
                eloProvisional1v1,
                leagueSummary.matchesSinceIndividualStats(),
                leagueSummary.matchesSinceOwnGoalsStats(),
                leagueSummary.teamGoalsScored(),
                leagueSummary.teamGoalsConceded(),
                leagueSummary.cleanSheets(),
                computePerMatchRate(leagueSummary.goals(), leagueSummary.matchesSinceIndividualStats()),
                computePerMatchRate(leagueSummary.assists(), leagueSummary.matchesSinceIndividualStats()),
                computePerMatchRate(leagueSummary.goals() + leagueSummary.assists(), leagueSummary.matchesSinceIndividualStats()),
                computePerMatchRate(leagueSummary.ownGoals(), leagueSummary.matchesSinceOwnGoalsStats()),
                computePerMatchRate(leagueSummary.teamGoalsScored(), leagueSummary.matchesPlayed()),
                computePerMatchRate(leagueSummary.teamGoalsConceded(), leagueSummary.matchesPlayed()),
                leagueFormatStats
        );
    }

    private Map<String, StatsDto.PlayerFormatBreakdown> buildFormatStatsMap(
            List<Match> sortedMatches,
            String playerId,
            Map<String, Season> seasonsById
    ) {
        if (sortedMatches == null || sortedMatches.isEmpty()) {
            return Map.of();
        }
        List<Match> matches2v2 = new ArrayList<>();
        List<Match> matches1v1 = new ArrayList<>();
        for (Match m : sortedMatches) {
            String fmt = resolveMatchFormat(m, seasonsById);
            if (LeagueMatchFormat.ONE_VS_ONE.name().equals(fmt)) {
                matches1v1.add(m);
            } else {
                matches2v2.add(m);
            }
        }
        Map<String, StatsDto.PlayerFormatBreakdown> result = new LinkedHashMap<>();
        if (!matches2v2.isEmpty()) {
            MatchMetricsSummary s2 = computeMatchMetricsSummary(matches2v2, playerId);
            if (s2.matchesPlayed() > 0) {
                result.put(LeagueMatchFormat.TWO_VS_TWO.name(), toFormatBreakdown(s2));
            }
        }
        if (!matches1v1.isEmpty()) {
            MatchMetricsSummary s1 = computeMatchMetricsSummary(matches1v1, playerId);
            if (s1.matchesPlayed() > 0) {
                result.put(LeagueMatchFormat.ONE_VS_ONE.name(), toFormatBreakdown(s1));
            }
        }
        return result.isEmpty() ? Map.of() : Collections.unmodifiableMap(result);
    }

    private StatsDto.PlayerFormatBreakdown toFormatBreakdown(MatchMetricsSummary summary) {
        return new StatsDto.PlayerFormatBreakdown(
                summary.matchesPlayed(),
                summary.wins(),
                summary.draws(),
                summary.losses(),
                summary.teamGoalsScored(),
                summary.teamGoalsConceded(),
                summary.cleanSheets(),
                computeWinRatio(summary.wins(), summary.draws(), summary.matchesPlayed()),
                computeWinPercentage(summary.wins(), summary.matchesPlayed()),
                computePerMatchRate(summary.teamGoalsScored(), summary.matchesPlayed()),
                computePerMatchRate(summary.teamGoalsConceded(), summary.matchesPlayed()),
                summary.matchesSinceIndividualStats(),
                summary.matchesSinceOwnGoalsStats(),
                summary.goals(),
                summary.assists(),
                summary.ownGoals(),
                summary.yellowCards(),
                summary.redCards(),
                summary.hattricks(),
                computePerMatchRate(summary.goals(), summary.matchesSinceIndividualStats()),
                computePerMatchRate(summary.assists(), summary.matchesSinceIndividualStats()),
                computePerMatchRate(summary.goals() + summary.assists(), summary.matchesSinceIndividualStats()),
                computePerMatchRate(summary.ownGoals(), summary.matchesSinceOwnGoalsStats()),
                summary.winStreak(),
                summary.unbeatenStreak(),
                summary.drawStreak(),
                summary.lossStreak(),
                summary.cleanSheetStreak(),
                summary.scoringStreak(),
                summary.braceStreak()
        );
    }

    private MatchMetricsSummary computeMatchMetricsSummary(List<Match> sortedMatches, String playerId) {
        int matchesPlayed = 0, matchesSinceIndividualStats = 0, matchesSinceOwnGoalsStats = 0;
        int wins = 0, draws = 0, losses = 0;
        int teamGoalsScored = 0, teamGoalsConceded = 0, cleanSheets = 0;
        int goals = 0, ownGoals = 0, assists = 0, yellowCards = 0, redCards = 0, hattricks = 0;

        LocalDateTime lastMatchAt = null, lastWinAt = null, lastDrawAt = null, lastLossAt = null;
        LocalDateTime lastGoalAt = null, lastAssistAt = null, lastHattrickAt = null;

        int curWin = 0, bestWin = 0;
        int curUnbeaten = 0, bestUnbeaten = 0;
        int curDraw = 0, bestDraw = 0;
        int curLoss = 0, bestLoss = 0;
        int curClean = 0, bestClean = 0;
        int curGoal = 0, bestGoal = 0;
        int curBrace = 0, bestBrace = 0;

        for (Match m : sortedMatches) {
            PlayerMatchView matchView = findPlayerInMatch(m, playerId);
            if (matchView == null) {
                continue;
            }

            matchesPlayed++;
            teamGoalsScored += matchView.scored();
            teamGoalsConceded += matchView.conceded();

            LocalDateTime ts = m.getCreatedAt();
            lastMatchAt = ts;

            Match.PlayerStats ps = matchView.stats();
            if (StatsCutoffConstants.isIndividualStatsEligible(ts)) {
                matchesSinceIndividualStats++;
                goals += ps.getGoals();
                assists += ps.getAssists();
                yellowCards += ps.getYellowCards();
                redCards += ps.getRedCards();

                if (ps.getGoals() >= 1) {
                    lastGoalAt = ts;
                    curGoal++;
                    bestGoal = Math.max(bestGoal, curGoal);
                } else {
                    curGoal = 0;
                }

                if (ps.getGoals() >= 2) {
                    curBrace++;
                    bestBrace = Math.max(bestBrace, curBrace);
                } else {
                    curBrace = 0;
                }

                if (ps.getGoals() >= 3) {
                    hattricks++;
                    lastHattrickAt = ts;
                }

                if (ps.getAssists() >= 1) {
                    lastAssistAt = ts;
                }
            }

            if (StatsCutoffConstants.isOwnGoalsStatsEligible(ts)) {
                matchesSinceOwnGoalsStats++;
                ownGoals += ps.getOwnGoals();
            }

            if (matchView.conceded() == 0) {
                cleanSheets++;
                curClean++;
                bestClean = Math.max(bestClean, curClean);
            } else {
                curClean = 0;
            }

            if (matchView.scored() > matchView.conceded()) {
                wins++;
                lastWinAt = ts;
                curWin++; bestWin = Math.max(bestWin, curWin);
                curUnbeaten++; bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
                curDraw = 0;
                curLoss = 0;
            } else if (matchView.scored() == matchView.conceded()) {
                draws++;
                lastDrawAt = ts;
                curDraw++; bestDraw = Math.max(bestDraw, curDraw);
                curUnbeaten++; bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
                curWin = 0;
                curLoss = 0;
            } else {
                losses++;
                lastLossAt = ts;
                curLoss++; bestLoss = Math.max(bestLoss, curLoss);
                curWin = 0;
                curDraw = 0;
                curUnbeaten = 0;
            }
        }

        return new MatchMetricsSummary(
                matchesPlayed, matchesSinceIndividualStats, matchesSinceOwnGoalsStats,
                wins, draws, losses, teamGoalsScored, teamGoalsConceded, cleanSheets,
                goals, ownGoals, assists, yellowCards, redCards, hattricks,
                lastMatchAt, lastWinAt, lastDrawAt, lastLossAt, lastGoalAt, lastAssistAt, lastHattrickAt,
                new StatsDto.StreakMetric(curWin, bestWin),
                new StatsDto.StreakMetric(curUnbeaten, bestUnbeaten),
                new StatsDto.StreakMetric(curDraw, bestDraw),
                new StatsDto.StreakMetric(curLoss, bestLoss),
                new StatsDto.StreakMetric(curClean, bestClean),
                new StatsDto.StreakMetric(curGoal, bestGoal),
                new StatsDto.StreakMetric(curBrace, bestBrace)
        );
    }

    private Map<String, League> resolveVisibleLeaguesMap(AppUser currentUser) {
        Set<String> memberLeagueIds = currentUser != null ? accessService.getMemberLeagueIds(currentUser.getId()) : Set.of();
        Set<String> editorLeagueIds = currentUser != null ? accessService.getEditorLeagueIds(currentUser.getId()) : Set.of();

        Map<String, League> candidateLeagues = new LinkedHashMap<>();
        for (League l : leagueRepository.findByVisibilityIgnoreCase(League.VISIBILITY_PUBLIC)) {
            candidateLeagues.put(l.getId(), l);
        }
        if (currentUser != null) {
            for (League l : leagueRepository.findByOwnerId(currentUser.getId())) {
                candidateLeagues.put(l.getId(), l);
            }
            Set<String> candidateIds = new LinkedHashSet<>(memberLeagueIds);
            candidateIds.addAll(editorLeagueIds);
            candidateIds.addAll(currentUser.getWatchedLeagueIdsSafe());
            candidateIds.removeAll(candidateLeagues.keySet());
            if (!candidateIds.isEmpty()) {
                for (League l : leagueRepository.findAllById(candidateIds)) {
                    candidateLeagues.put(l.getId(), l);
                }
            }
        }

        Map<String, League> visibleLeaguesMap = new LinkedHashMap<>();
        for (League l : candidateLeagues.values()) {
            boolean visible = currentUser != null
                    ? accessService.canViewLeague(currentUser, l, memberLeagueIds, editorLeagueIds)
                    : League.VISIBILITY_PUBLIC.equalsIgnoreCase(l.getEffectiveVisibility());
            if (visible) {
                visibleLeaguesMap.put(l.getId(), l);
            }
        }
        return visibleLeaguesMap;
    }

    private record MatchMetricsSummary(
            int matchesPlayed,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats,
            int wins,
            int draws,
            int losses,
            int teamGoalsScored,
            int teamGoalsConceded,
            int cleanSheets,
            int goals,
            int ownGoals,
            int assists,
            int yellowCards,
            int redCards,
            int hattricks,
            LocalDateTime lastMatchAt,
            LocalDateTime lastWinAt,
            LocalDateTime lastDrawAt,
            LocalDateTime lastLossAt,
            LocalDateTime lastGoalAt,
            LocalDateTime lastAssistAt,
            LocalDateTime lastHattrickAt,
            StatsDto.StreakMetric winStreak,
            StatsDto.StreakMetric unbeatenStreak,
            StatsDto.StreakMetric drawStreak,
            StatsDto.StreakMetric lossStreak,
            StatsDto.StreakMetric cleanSheetStreak,
            StatsDto.StreakMetric scoringStreak,
            StatsDto.StreakMetric braceStreak
    ) {}

    @Cacheable(value = "playerCareerStats", key = "#playerId + '-' + (#currentUser != null ? #currentUser.id : 'anon')")
    public StatsDto.PlayerCareerStatsResponse generatePlayerCareerStats(String playerId, AppUser currentUser) {
        Map<String, Player> playersMap = adminService.getPlayersMap();
        Player player = playersMap.get(playerId);
        if (player == null) {
            throw new NoSuchElementException("Gracz nie istnieje: " + playerId);
        }

        boolean ownedByCurrentUser = currentUser != null && currentUser.getId().equals(player.getUserId());
        boolean managedByCurrentUser = currentUser != null && currentUser.getId().equals(player.getManagedByUserId());

        Map<String, League> visibleLeaguesMap = resolveVisibleLeaguesMap(currentUser);

        List<Match> finishedMatches = matchRepository.findByPlayerInvolvement(playerId).stream()
                .filter(Match::isFinished)
                .filter(m -> m.getLeagueId() != null && visibleLeaguesMap.containsKey(m.getLeagueId()))
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        boolean inVisibleRoster = visibleLeaguesMap.values().stream()
                .anyMatch(l -> l.getRosterPlayerIdsSafe().contains(playerId));
        if (!ownedByCurrentUser && !managedByCurrentUser && finishedMatches.isEmpty() && !inVisibleRoster) {
            throw new AccessDeniedException("Brak dostępu do profilu tego gracza");
        }

        if (finishedMatches.isEmpty()) {
            return new StatsDto.PlayerCareerStatsResponse(
                    player.getId(),
                    player.getAlias(),
                    player.getImageUrl(),
                    ownedByCurrentUser,
                    null,
                    null,
                    new StatsDto.PlayerCareerTotals(
                            0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.0, 0.0, BigDecimal.valueOf(1000), 0, 0,
                            0, 0, 0, 0, 0, null, null, null, null, null, null
                    ),
                    List.of(),
                    List.of(),
                    List.of(),
                    Map.of()
            );
        }

        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Set<String> leagueIdsPlayed = finishedMatches.stream()
                .map(Match::getLeagueId)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        Map<String, Season> seasonsMap = leagueIdsPlayed.isEmpty()
                ? Map.of()
                : seasonRepository.findByLeagueIdIn(leagueIdsPlayed).stream()
                        .collect(Collectors.toMap(Season::getId, s -> s, (a, b) -> a));

        Map<String, Map<String, PlayerRatingHistory>> ratingByLeagueAndMatch = new HashMap<>();
        Map<String, BigDecimal> currentEloByLeague = new HashMap<>();
        Map<String, BigDecimal> currentElo1v1ByLeague = new HashMap<>();
        Map<String, BigDecimal> currentElo2v2ByLeague = new HashMap<>();
        Map<String, Integer> matchesCount1v1ByLeague = new HashMap<>();
        Map<String, Integer> matchesCount2v2ByLeague = new HashMap<>();
        Map<String, Map<String, BigDecimal>> allPlayersLatestEloByLeague = new HashMap<>();
        Map<String, Map<String, Map<String, BigDecimal>>> allPlayersEloByMatchByLeague = new HashMap<>();
        Map<String, Map<String, String>> aliasesByLeague = new HashMap<>();

        Map<String, List<PlayerRatingHistory>> playerHistByLeague = leagueIdsPlayed.isEmpty()
                ? Map.of()
                : ratingHistoryRepository.findByLeagueIdInAndPlayerIdOrderByLastMatchAtAsc(leagueIdsPlayed, playerId).stream()
                        .filter(rh -> rh.getLeagueId() != null)
                        .collect(Collectors.groupingBy(PlayerRatingHistory::getLeagueId));

        for (String lId : leagueIdsPlayed) {
            List<PlayerRatingHistory> hist = playerHistByLeague.getOrDefault(lId, List.of());
            Map<String, PlayerRatingHistory> byMatch = new HashMap<>();
            BigDecimal lastElo2v2 = BigDecimal.valueOf(1000);
            BigDecimal lastElo1v1 = BigDecimal.valueOf(1000);
            int count2v2 = 0;
            int count1v1 = 0;
            for (PlayerRatingHistory rh : hist) {
                if (rh.getMatchId() != null) {
                    byMatch.put(rh.getMatchId(), rh);
                }
                boolean is1v1 = "ONE_VS_ONE".equals(rh.getEffectiveMatchFormat());
                if (is1v1) {
                    count1v1++;
                } else {
                    count2v2++;
                }
                if (rh.getRatingAfter() != null) {
                    if (is1v1) {
                        lastElo1v1 = rh.getRatingAfter();
                    } else {
                        lastElo2v2 = rh.getRatingAfter();
                    }
                }
            }
            ratingByLeagueAndMatch.put(lId, byMatch);
            currentElo2v2ByLeague.put(lId, lastElo2v2);
            currentElo1v1ByLeague.put(lId, lastElo1v1);
            matchesCount2v2ByLeague.put(lId, count2v2);
            matchesCount1v1ByLeague.put(lId, count1v1);
            currentEloByLeague.put(lId, lastElo2v2.max(lastElo1v1));
            aliasesByLeague.put(lId, leagueTeamAliasService.getAliasMap(lId));
        }

        Map<String, CareerAccumulator> leagueTotals = new LinkedHashMap<>();
        Map<String, Map<String, CareerAccumulator>> seasonTotals = new LinkedHashMap<>();
        Map<String, List<Match>> matchesByLeague = new LinkedHashMap<>();
        Map<String, String> seasonFormatFallback = new HashMap<>();
        Map<String, BigDecimal> seasonEndElo = new HashMap<>();
        Map<String, MatchTracker> clubCareerTracker = new HashMap<>();

        CareerAccumulator overallAcc = new CareerAccumulator();
        int curWin = 0, bestWin = 0, curUnbeaten = 0, bestUnbeaten = 0;

        for (Match m : finishedMatches) {
            PlayerMatchView mv = findPlayerInMatch(m, playerId);
            if (mv == null) {
                continue;
            }
            String lId = m.getLeagueId();
            String sId = m.getSeasonId() != null ? m.getSeasonId() : "unknown";
            Match.PlayerStats ps = mv.stats();

            boolean win = mv.scored() > mv.conceded();
            boolean draw = mv.scored() == mv.conceded();

            if (win) {
                curWin++; bestWin = Math.max(bestWin, curWin);
                curUnbeaten++; bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
            } else if (draw) {
                curWin = 0;
                curUnbeaten++; bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
            } else {
                curWin = 0;
                curUnbeaten = 0;
            }

            overallAcc.add(win, draw, mv.scored(), mv.conceded(), ps, m.getCreatedAt());
            matchesByLeague.computeIfAbsent(lId, k -> new ArrayList<>()).add(m);
            seasonFormatFallback.putIfAbsent(sId, resolveMatchFormat(m, seasonsMap));

            leagueTotals.computeIfAbsent(lId, k -> new CareerAccumulator())
                    .add(win, draw, mv.scored(), mv.conceded(), ps, m.getCreatedAt());
            seasonTotals.computeIfAbsent(lId, k -> new LinkedHashMap<>())
                    .computeIfAbsent(sId, k -> new CareerAccumulator())
                    .add(win, draw, mv.scored(), mv.conceded(), ps, m.getCreatedAt());

            PlayerRatingHistory rh = ratingByLeagueAndMatch.getOrDefault(lId, Map.of()).get(m.getId());
            if (rh != null && rh.getRatingAfter() != null) {
                seasonEndElo.put(sId, rh.getRatingAfter());
            }

            if (mv.playerTeamId() != null && !mv.playerTeamId().isBlank()) {
                clubCareerTracker.computeIfAbsent(mv.playerTeamId(), k -> new MatchTracker())
                        .addMatch(win, draw, mv.scored(), mv.conceded());
            }
        }

        Set<String> standingsSeasonIds = new LinkedHashSet<>();
        Set<String> eloCupSeasonIds = new LinkedHashSet<>();
        for (Map.Entry<String, Map<String, CareerAccumulator>> lEntry : seasonTotals.entrySet()) {
            for (String sId : lEntry.getValue().keySet()) {
                if ("unknown".equals(sId)) {
                    continue;
                }
                Season s = seasonsMap.get(sId);
                boolean isCup = s != null && Season.COMPETITION_TYPE_CUP.equals(s.getEffectiveCompetitionType());
                if (!isCup) {
                    standingsSeasonIds.add(sId);
                } else if (!(s.getCupConfig() != null
                        && Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(s.getCupConfig().getBracketMode()))
                        && SeasonService.isPlayerTableEnabled(s)) {
                    standingsSeasonIds.add(sId);
                    String sortBy = s.getCupConfig().getPlayerTableSortBy();
                    if (sortBy == null || Season.CupConfig.SORT_BY_ELO.equalsIgnoreCase(sortBy)) {
                        eloCupSeasonIds.add(sId);
                    }
                }
            }
        }
        Map<String, List<Match>> finishedMatchesBySeason = standingsSeasonIds.isEmpty()
                ? Map.of()
                : matchRepository.findBySeasonIdInAndFinished(standingsSeasonIds, true).stream()
                        .filter(m -> m.getSeasonId() != null)
                        .collect(Collectors.groupingBy(Match::getSeasonId));

        if (!eloCupSeasonIds.isEmpty()) {
            Map<String, Set<String>> cupPlayersByLeague = new HashMap<>();
            for (String cupSeasonId : eloCupSeasonIds) {
                for (Match cm : finishedMatchesBySeason.getOrDefault(cupSeasonId, List.of())) {
                    if (cm.getLeagueId() == null) continue;
                    Set<String> ids = cupPlayersByLeague.computeIfAbsent(cm.getLeagueId(), k -> new HashSet<>());
                    collectPlayerIdsFromSide(cm.getHomeSide(), ids);
                    collectPlayerIdsFromSide(cm.getAwaySide(), ids);
                }
            }
            for (Map.Entry<String, Set<String>> cpEntry : cupPlayersByLeague.entrySet()) {
                String lId = cpEntry.getKey();
                Set<String> cupPlayerIds = cpEntry.getValue();
                if (cupPlayerIds.isEmpty()) continue;
                Map<String, BigDecimal> latestByPlayer = new HashMap<>();
                Map<String, Map<String, BigDecimal>> eloByMatchAll = new HashMap<>();
                for (PlayerRatingHistory rh : ratingHistoryRepository.findByLeagueIdAndPlayerIdInOrderByLastMatchAtAsc(lId, cupPlayerIds)) {
                    if (rh.getPlayerId() != null && rh.getRatingAfter() != null) {
                        latestByPlayer.put(rh.getPlayerId(), rh.getRatingAfter());
                        if (rh.getMatchId() != null) {
                            eloByMatchAll.computeIfAbsent(rh.getMatchId(), k -> new HashMap<>())
                                    .put(rh.getPlayerId(), rh.getRatingAfter());
                        }
                    }
                }
                allPlayersLatestEloByLeague.put(lId, latestByPlayer);
                allPlayersEloByMatchByLeague.put(lId, eloByMatchAll);
            }
        }

        List<StatsDto.PlayerLeagueCareerStats> leaguesList = new ArrayList<>();
        Map<String, List<SeasonTableEntryDTO>> seasonStandingsCache = new HashMap<>();
        int totalSeasonsCount = 0;
        int totalSeasonTitlesCount = 0;
        int totalCupTitlesCount = 0;
        for (Map.Entry<String, CareerAccumulator> entry : leagueTotals.entrySet()) {
            String lId = entry.getKey();
            CareerAccumulator lAcc = entry.getValue();
            League league = visibleLeaguesMap.get(lId);
            String leagueName = league != null ? league.getName() : "Liga";
            Map<String, Player> leaguePlayersMap = adminService.getPlayersMapForLeague(lId);

            int leagueSeasonTitles = 0;
            int leagueCupTitles = 0;

            List<StatsDto.PlayerSeasonCareerStats> seasonStatsList = new ArrayList<>();
            Map<String, CareerAccumulator> bySeason = seasonTotals.getOrDefault(lId, Map.of());
            for (Map.Entry<String, CareerAccumulator> sEntry : bySeason.entrySet()) {
                String sId = sEntry.getKey();
                CareerAccumulator sAcc = sEntry.getValue();
                Season season = seasonsMap.get(sId);
                String competitionType = season != null ? season.getEffectiveCompetitionType() : Season.COMPETITION_TYPE_SEASON;
                boolean isCup = Season.COMPETITION_TYPE_CUP.equals(competitionType);
                String seasonStatus = season != null && season.getStatus() != null
                        ? season.getStatus()
                        : Season.STATUS_FINISHED;
                boolean seasonFinished = Season.STATUS_FINISHED.equalsIgnoreCase(seasonStatus);
                int minMatchesRequired = SeasonService.resolveMinMatchesRequired(season);

                Integer rank = null;
                boolean qualified = minMatchesRequired <= 0;
                if (!"unknown".equals(sId)) {
                    if (!isCup) {
                        List<SeasonTableEntryDTO> standings = seasonStandingsCache.computeIfAbsent(sId, id ->
                                SeasonService.computeRankedStandings(
                                        finishedMatchesBySeason.getOrDefault(id, List.of()),
                                        leaguePlayersMap,
                                        minMatchesRequired,
                                        seasonFinished
                                )
                        );
                        SeasonTableEntryDTO playerRow = standings.stream()
                                .filter(row -> playerId.equals(row.getPlayerId()))
                                .findFirst()
                                .orElse(null);
                        if (playerRow != null) {
                            rank = playerRow.getRank();
                            qualified = playerRow.isQualified();
                        }
                        if (seasonFinished && qualified && rank != null && rank == 1) {
                            leagueSeasonTitles++;
                        }
                    } else if (season != null && season.getCupConfig() != null
                            && Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(season.getCupConfig().getBracketMode())) {
                        rank = resolveParticipantsCupRank(season.getCupConfig(), playerId);
                        qualified = true;
                        if (seasonFinished && rank != null && rank == 1) {
                            leagueCupTitles++;
                        }
                    } else if (SeasonService.isPlayerTableEnabled(season)) {
                        String sortBy = season.getCupConfig().getPlayerTableSortBy();
                        List<SeasonTableEntryDTO> standings = seasonStandingsCache.computeIfAbsent(sId, id -> {
                            List<Match> cupMatches = finishedMatchesBySeason.getOrDefault(id, List.of()).stream()
                                    .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                                    .toList();
                            Map<String, BigDecimal> cupEloMap = new HashMap<>(
                                    allPlayersLatestEloByLeague.getOrDefault(lId, Map.of())
                            );
                            Map<String, Map<String, BigDecimal>> eloByMatch = allPlayersEloByMatchByLeague.getOrDefault(lId, Map.of());
                            for (Match cm : cupMatches) {
                                Map<String, BigDecimal> mElo = eloByMatch.get(cm.getId());
                                if (mElo != null) {
                                    cupEloMap.putAll(mElo);
                                }
                            }
                            return SeasonService.computeRankedStandings(
                                    cupMatches,
                                    leaguePlayersMap,
                                    minMatchesRequired,
                                    seasonFinished,
                                    sortBy,
                                    cupEloMap
                            );
                        });
                        SeasonTableEntryDTO playerRow = standings.stream()
                                .filter(row -> playerId.equals(row.getPlayerId()))
                                .findFirst()
                                .orElse(null);
                        if (playerRow != null) {
                            rank = playerRow.getRank();
                            qualified = playerRow.isQualified();
                        }
                        if (seasonFinished && qualified && rank != null && rank == 1) {
                            leagueCupTitles++;
                        }
                    } else {
                        qualified = false;
                    }
                }

                String seasonMatchFormat = season != null
                        ? season.getEffectiveMatchFormat().name()
                        : seasonFormatFallback.getOrDefault(sId, LeagueMatchFormat.DEFAULT.name());
                BigDecimal fallbackSeasonElo = LeagueMatchFormat.ONE_VS_ONE.name().equals(seasonMatchFormat)
                        ? currentElo1v1ByLeague.getOrDefault(lId, BigDecimal.valueOf(1000))
                        : currentElo2v2ByLeague.getOrDefault(lId, BigDecimal.valueOf(1000));

                seasonStatsList.add(new StatsDto.PlayerSeasonCareerStats(
                        sId,
                        season != null ? season.getName() : "Sezon",
                        competitionType,
                        seasonStatus,
                        season != null ? season.getStartDate() : null,
                        season != null ? season.getEndDate() : null,
                        sAcc.matches,
                        sAcc.wins,
                        sAcc.draws,
                        sAcc.losses,
                        sAcc.goals,
                        sAcc.assists,
                        sAcc.ownGoals,
                        sAcc.yellowCards,
                        sAcc.redCards,
                        computeWinRatio(sAcc.wins, sAcc.draws, sAcc.matches),
                        computeWinPercentage(sAcc.wins, sAcc.matches),
                        seasonEndElo.getOrDefault(sId, fallbackSeasonElo),
                        rank,
                        qualified,
                        minMatchesRequired,
                        seasonMatchFormat,
                        sAcc.matchesSinceIndividualStats,
                        sAcc.matchesSinceOwnGoalsStats,
                        sAcc.teamGoalsScored,
                        sAcc.teamGoalsConceded,
                        sAcc.cleanSheets,
                        computePerMatchRate(sAcc.goals, sAcc.matchesSinceIndividualStats),
                        computePerMatchRate(sAcc.assists, sAcc.matchesSinceIndividualStats),
                        computePerMatchRate(sAcc.goals + sAcc.assists, sAcc.matchesSinceIndividualStats),
                        computePerMatchRate(sAcc.ownGoals, sAcc.matchesSinceOwnGoalsStats),
                        computePerMatchRate(sAcc.teamGoalsScored, sAcc.matches),
                        computePerMatchRate(sAcc.teamGoalsConceded, sAcc.matches)
                ));
            }
            seasonStatsList.sort(Comparator.comparing(StatsDto.PlayerSeasonCareerStats::startDate,
                    Comparator.nullsLast(Comparator.reverseOrder())));
            totalSeasonsCount += seasonStatsList.size();
            totalSeasonTitlesCount += leagueSeasonTitles;
            totalCupTitlesCount += leagueCupTitles;

            int m2v2 = matchesCount2v2ByLeague.getOrDefault(lId, 0);
            int m1v1 = matchesCount1v1ByLeague.getOrDefault(lId, 0);
            Map<String, StatsDto.PlayerFormatBreakdown> leagueFormatStats = buildFormatStatsMap(
                    matchesByLeague.getOrDefault(lId, List.of()), playerId, seasonsMap
            );
            leaguesList.add(new StatsDto.PlayerLeagueCareerStats(
                    lId,
                    leagueName,
                    currentEloByLeague.getOrDefault(lId, BigDecimal.valueOf(1000)),
                    lAcc.matches,
                    lAcc.wins,
                    lAcc.draws,
                    lAcc.losses,
                    lAcc.goals,
                    lAcc.assists,
                    lAcc.ownGoals,
                    lAcc.yellowCards,
                    lAcc.redCards,
                    computeWinRatio(lAcc.wins, lAcc.draws, lAcc.matches),
                    computeWinPercentage(lAcc.wins, lAcc.matches),
                    leagueSeasonTitles,
                    leagueCupTitles,
                    seasonStatsList,
                    currentElo2v2ByLeague.getOrDefault( lId, BigDecimal.valueOf(1000)),
                    currentElo1v1ByLeague.getOrDefault( lId, BigDecimal.valueOf(1000)),
                    m2v2,
                    m1v1,
                    m2v2 < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD,
                    m1v1 < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD,
                    lAcc.matchesSinceIndividualStats,
                    lAcc.matchesSinceOwnGoalsStats,
                    lAcc.teamGoalsScored,
                    lAcc.teamGoalsConceded,
                    lAcc.cleanSheets,
                    computePerMatchRate(lAcc.goals, lAcc.matchesSinceIndividualStats),
                    computePerMatchRate(lAcc.assists, lAcc.matchesSinceIndividualStats),
                    computePerMatchRate(lAcc.goals + lAcc.assists, lAcc.matchesSinceIndividualStats),
                    computePerMatchRate(lAcc.ownGoals, lAcc.matchesSinceOwnGoalsStats),
                    computePerMatchRate(lAcc.teamGoalsScored, lAcc.matches),
                    computePerMatchRate(lAcc.teamGoalsConceded, lAcc.matches),
                    leagueFormatStats
            ));
        }
        leaguesList.sort(Comparator.comparingInt(StatsDto.PlayerLeagueCareerStats::matchesPlayed).reversed());

        List<StatsDto.PlayerRecentMatchDto> recentMatches = new ArrayList<>();
        for (int i = finishedMatches.size() - 1; i >= 0 && recentMatches.size() < 10; i--) {
            Match m = finishedMatches.get(i);
            PlayerMatchView mv = findPlayerInMatch(m, playerId);
            if (mv == null) continue;
            String lId = m.getLeagueId();
            League league = visibleLeaguesMap.get(lId);
            Season season = seasonsMap.get(m.getSeasonId());
            Map<String, String> lAliases = aliasesByLeague.getOrDefault(lId, Map.of());

            Team playerTeam = mv.playerTeamId() != null ? teamsMap.get(mv.playerTeamId()) : null;
            Team oppTeam = mv.opponentTeamId() != null ? teamsMap.get(mv.opponentTeamId()) : null;
            String pTeamName = playerTeam != null ? LeagueTeamAliasService.resolveDisplayName(playerTeam, lAliases) : "Drużyna";
            String oTeamName = oppTeam != null ? LeagueTeamAliasService.resolveDisplayName(oppTeam, lAliases) : "Rywal";

            PlayerRatingHistory rh = ratingByLeagueAndMatch.getOrDefault(lId, Map.of()).get(m.getId());
            BigDecimal eloAfter = rh != null ? rh.getRatingAfter() : null;
            BigDecimal eloDelta = (rh != null && rh.getRatingAfter() != null && rh.getRatingBefore() != null)
                    ? rh.getRatingAfter().subtract(rh.getRatingBefore())
                    : null;

            String result = mv.scored() > mv.conceded() ? "W" : (mv.scored() == mv.conceded() ? "D" : "L");
            List<String> teammateAliases = mv.teammateIds().stream()
                    .map(id -> Optional.ofNullable(playersMap.get(id)).map(Player::getAlias).orElse("Gracz"))
                    .toList();
            List<String> opponentAliases = mv.opponentIds().stream()
                    .map(id -> Optional.ofNullable(playersMap.get(id)).map(Player::getAlias).orElse("Gracz"))
                    .toList();
            boolean indEligible = StatsCutoffConstants.isIndividualStatsEligible(m.getCreatedAt());
            boolean ownEligible = StatsCutoffConstants.isOwnGoalsStatsEligible(m.getCreatedAt());
            recentMatches.add(new StatsDto.PlayerRecentMatchDto(
                    m.getId(),
                    lId,
                    league != null ? league.getName() : "Liga",
                    m.getSeasonId(),
                    season != null ? season.getName() : "Sezon",
                    m.getCreatedAt(),
                    pTeamName,
                    oTeamName,
                    mv.scored(),
                    mv.conceded(),
                    result,
                    indEligible ? mv.stats().getGoals() : 0,
                    indEligible ? mv.stats().getAssists() : 0,
                    ownEligible ? mv.stats().getOwnGoals() : 0,
                    indEligible ? mv.stats().getYellowCards() : 0,
                    indEligible ? mv.stats().getRedCards() : 0,
                    eloAfter,
                    eloDelta,
                    teammateAliases,
                    opponentAliases,
                    resolveMatchFormat(m, seasonsMap)
            ));
        }

        int totalMatches = overallAcc.matches;
        BigDecimal highestElo = currentEloByLeague.values().stream()
                .max(BigDecimal::compareTo)
                .orElse(BigDecimal.valueOf(1000));

        List<FunFact> careerFacts = buildCareerFunFacts(
                player,
                leaguesList,
                clubCareerTracker,
                teamsMap,
                overallAcc.matchesSinceIndividualStats,
                overallAcc.goals,
                overallAcc.assists,
                bestWin,
                bestUnbeaten,
                finishedMatches,
                playersMap
        );

        Map<String, StatsDto.PlayerFormatBreakdown> careerFormatStats = buildFormatStatsMap(finishedMatches, playerId, seasonsMap);

        Match lastFinishedMatch = finishedMatches.getLast();
        LocalDateTime lastMatchAt = lastFinishedMatch.getCreatedAt();
        League lastLeague = lastFinishedMatch.getLeagueId() != null ? visibleLeaguesMap.get(lastFinishedMatch.getLeagueId()) : null;
        String lastMatchLeagueName = lastLeague != null ? lastLeague.getName() : null;

        return new StatsDto.PlayerCareerStatsResponse(
                player.getId(),
                player.getAlias(),
                player.getImageUrl(),
                ownedByCurrentUser,
                lastMatchAt,
                lastMatchLeagueName,
                new StatsDto.PlayerCareerTotals(
                        leaguesList.size(),
                        totalSeasonsCount,
                        totalMatches,
                        overallAcc.wins,
                        overallAcc.draws,
                        overallAcc.losses,
                        overallAcc.goals,
                        overallAcc.assists,
                        overallAcc.ownGoals,
                        overallAcc.yellowCards,
                        overallAcc.redCards,
                        computeWinRatio(overallAcc.wins, overallAcc.draws, totalMatches),
                        computeWinPercentage(overallAcc.wins, totalMatches),
                        highestElo,
                        totalSeasonTitlesCount,
                        totalCupTitlesCount,
                        overallAcc.matchesSinceIndividualStats,
                        overallAcc.matchesSinceOwnGoalsStats,
                        overallAcc.teamGoalsScored,
                        overallAcc.teamGoalsConceded,
                        overallAcc.cleanSheets,
                        computePerMatchRate(overallAcc.goals, overallAcc.matchesSinceIndividualStats),
                        computePerMatchRate(overallAcc.assists, overallAcc.matchesSinceIndividualStats),
                        computePerMatchRate(overallAcc.goals + overallAcc.assists, overallAcc.matchesSinceIndividualStats),
                        computePerMatchRate(overallAcc.ownGoals, overallAcc.matchesSinceOwnGoalsStats),
                        computePerMatchRate(overallAcc.teamGoalsScored, totalMatches),
                        computePerMatchRate(overallAcc.teamGoalsConceded, totalMatches)
                ),
                leaguesList,
                recentMatches,
                careerFacts,
                careerFormatStats
        );
    }

    private Integer resolveParticipantsCupRank(Season.CupConfig cfg, String playerId) {
        if (cfg == null || cfg.getCupBracketSlots() == null || playerId == null) {
            return null;
        }
        for (Season.CupBracketSlot slot : cfg.getCupBracketSlots()) {
            String winnerId = slot.getWinnerEntryId();
            if (winnerId == null || winnerId.isBlank()) {
                continue;
            }
            boolean homeWon = winnerId.equals(slot.getHomeEntryId());
            boolean awayWon = winnerId.equals(slot.getAwayEntryId());
            if (!homeWon && !awayWon) {
                continue;
            }
            List<String> winningPlayers = homeWon ? slot.getHomePlayerIds() : slot.getAwayPlayerIds();
            List<String> losingPlayers = homeWon ? slot.getAwayPlayerIds() : slot.getHomePlayerIds();
            if ("FINAL".equalsIgnoreCase(slot.getRound())) {
                if (winningPlayers != null && winningPlayers.contains(playerId)) {
                    return 1;
                }
                if (losingPlayers != null && losingPlayers.contains(playerId)) {
                    return 2;
                }
            } else if ("THIRD_PLACE".equalsIgnoreCase(slot.getRound())) {
                if (winningPlayers != null && winningPlayers.contains(playerId)) {
                    return 3;
                }
            }
        }
        return null;
    }

    private List<FunFact> buildCareerFunFacts(
            Player player,
            List<StatsDto.PlayerLeagueCareerStats> leaguesList,
            Map<String, MatchTracker> clubTracker,
            Map<String, Team> teamsMap,
            int matchesSinceIndividualStats,
            int totalGoals,
            int totalAssists,
            int bestWinStreak,
            int bestUnbeatenStreak,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        List<FunFact> facts = new ArrayList<>();

        leaguesList.stream()
                .max(Comparator.comparing(StatsDto.PlayerLeagueCareerStats::currentElo))
                .ifPresent(bestLeague -> facts.add(new FunFact(
                        "Najwyższe ELO w karierze",
                        "Najmocniejszy ranking " + player.getAlias() + " w widocznych ligach.",
                        "🏆",
                        List.of(new FunFact.FunFactItem(
                                bestLeague.leagueName(),
                                bestLeague.currentElo().setScale(0, RoundingMode.HALF_UP) + " ELO"
                        ))
                )));

        clubTracker.entrySet().stream()
                .filter(e -> teamsMap.containsKey(e.getKey()))
                .filter(e -> !Optional.ofNullable(teamsMap.get(e.getKey()).getName()).orElse("").toLowerCase().contains("nieznan"))
                .max(Comparator.comparingInt(e -> e.getValue().getMatches()))
                .ifPresent(fav -> {
                    Team t = teamsMap.get(fav.getKey());
                    MatchTracker tr = fav.getValue();
                    String clubName = t.getNamePl() != null && !t.getNamePl().isBlank() ? t.getNamePl() : t.getName();
                    facts.add(new FunFact(
                            "Własna drużyna",
                            "Najczęściej wybierany zespół na kanapie.",
                            "👕",
                            List.of(new FunFact.FunFactItem(
                                    clubName,
                                    tr.getMatches() + " m. (" + tr.getWins() + " zw.)"
                            ))
                    ));
                });

        if (bestWinStreak >= 2 || bestUnbeatenStreak >= 3) {
            facts.add(new FunFact(
                    "Śpodowskie serie",
                    "Rekordowe passy bez porażki i zwycięstw z rzędu.",
                    "🔥",
                    List.of(
                            new FunFact.FunFactItem("Wygrane z rzędu", String.valueOf(bestWinStreak)),
                            new FunFact.FunFactItem("Bez porażki", String.valueOf(bestUnbeatenStreak))
                    )
            ));
        }

        if (matchesSinceIndividualStats > 0) {
            double contribPerMatch = (double) (totalGoals + totalAssists) / matchesSinceIndividualStats;
            facts.add(new FunFact(
                    "Wkład w grę (G+A)",
                    "Łączna liczba bramek i asyst od 21.07.2026.",
                    "⚽",
                    List.of(
                            new FunFact.FunFactItem("Gole + Asysty", (totalGoals + totalAssists) + " pkt"),
                            new FunFact.FunFactItem("Średnia / mecz", String.format(Locale.US, "%.2f", contribPerMatch))
                    )
            ));
        }

        // Najczęstszy partner z meczów kariery
        Map<String, Map<String, MatchTracker>> partners = new HashMap<>();
        for (Match m : finishedMatches) {
            extractRelations(m.getHomeSide(), m.getHomeSide(), m.getAwaySide(), partners, true);
            extractRelations(m.getAwaySide(), m.getAwaySide(), m.getHomeSide(), partners, true);
        }
        partners.getOrDefault(player.getId(), Map.of()).entrySet().stream()
                .filter(e -> playersMap.containsKey(e.getKey()) && e.getValue().getMatches() >= 2)
                .max(Comparator.comparingInt(e -> e.getValue().getMatches()))
                .ifPresent(topPartner -> {
                    String partnerAlias = playersMap.get(topPartner.getKey()).getAlias();
                    MatchTracker tr = topPartner.getValue();
                    facts.add(new FunFact(
                            "Nierozłączny duet",
                            "Sprawdzony kompan z murawy — z nim " + player.getAlias() + " dzielił boisko najczęściej.",
                            "🤝",
                            List.of(new FunFact.FunFactItem(
                                    partnerAlias,
                                    tr.getMatches() + " m. (" + tr.getWins() + " zw.)"
                            ))
                    ));
                });

        return facts;
    }

    private Double computePerMatchRate(int value, int matches) {
        if (matches <= 0) {
            return null;
        }
        return BigDecimal.valueOf(value)
                .divide(BigDecimal.valueOf(matches), 2, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private double computeWinRatio(int wins, int draws, int matches) {
        if (matches <= 0) return 0.0;
        int points = wins * 3 + draws;
        return BigDecimal.valueOf(points)
                .divide(BigDecimal.valueOf(matches), 2, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private double computeWinPercentage(int wins, int matches) {
        if (matches <= 0) return 0.0;
        return BigDecimal.valueOf(wins * 100.0 / matches)
                .setScale(1, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private static class CareerAccumulator {
        int matches, matchesSinceIndividualStats, matchesSinceOwnGoalsStats;
        int wins, draws, losses;
        int teamGoalsScored, teamGoalsConceded, cleanSheets;
        int goals, assists, ownGoals, yellowCards, redCards;

        void add(boolean win, boolean draw, int scored, int conceded, Match.PlayerStats ps, LocalDateTime createdAt) {
            matches++;
            if (win) wins++;
            else if (draw) draws++;
            else losses++;
            teamGoalsScored += scored;
            teamGoalsConceded += conceded;
            if (conceded == 0) {
                cleanSheets++;
            }
            if (StatsCutoffConstants.isIndividualStatsEligible(createdAt)) {
                matchesSinceIndividualStats++;
                goals += ps.getGoals();
                assists += ps.getAssists();
                yellowCards += ps.getYellowCards();
                redCards += ps.getRedCards();
            }
            if (StatsCutoffConstants.isOwnGoalsStatsEligible(createdAt)) {
                matchesSinceOwnGoalsStats++;
                ownGoals += ps.getOwnGoals();
            }
        }
    }

    private PlayerMatchView findPlayerInMatch(Match m, String playerId) {
        if (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null && m.getAwaySide() != null) {
            for (Match.PlayerStats ps : m.getHomeSide().getPlayers()) {
                if (playerId.equals(ps.getPlayerId())) {
                    return buildPlayerMatchView(ps, m.getHomeSide(), m.getAwaySide(), playerId);
                }
            }
        }
        if (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null && m.getHomeSide() != null) {
            for (Match.PlayerStats ps : m.getAwaySide().getPlayers()) {
                if (playerId.equals(ps.getPlayerId())) {
                    return buildPlayerMatchView(ps, m.getAwaySide(), m.getHomeSide(), playerId);
                }
            }
        }
        return null;
    }

    private PlayerMatchView buildPlayerMatchView(Match.PlayerStats ps, Match.MatchSide playerSide, Match.MatchSide opponentSide, String playerId) {
        List<String> teammates = playerSide.getPlayers() == null ? List.of() : playerSide.getPlayers().stream()
                .map(Match.PlayerStats::getPlayerId)
                .filter(id -> id != null && !id.equals(playerId))
                .toList();
        List<String> opponents = opponentSide.getPlayers() == null ? List.of() : opponentSide.getPlayers().stream()
                .map(Match.PlayerStats::getPlayerId)
                .filter(Objects::nonNull)
                .toList();
        return new PlayerMatchView(ps, playerSide.getGoals(), opponentSide.getGoals(),
                playerSide.getTeamId(), opponentSide.getTeamId(), teammates, opponents);
    }

    private record PlayerMatchView(
            Match.PlayerStats stats,
            int scored,
            int conceded,
            String playerTeamId,
            String opponentTeamId,
            List<String> teammateIds,
            List<String> opponentIds
    ) {}

    private StatsDto.Response buildScopeStats(List<Match> matches, Map<String, Player> playersMap,
                                              Map<String, Team> teamsMap, Map<String, String> leagueAliases,
                                              List<PlayerRatingHistory> ratingHistory,
                                              Set<String> activePlayerIds,
                                              boolean filterEloByTargetMatches) {
        if (matches.isEmpty()) {
            return new StatsDto.Response(
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    new StatsDto.Leaderboards(List.of(), List.of(), List.of(), List.of()),
                    List.of()
            );
        }

        Map<String, List<String>> formMap = new HashMap<>();
        Map<String, Integer> goalsMap = new HashMap<>();
        Map<String, Integer> assistsMap = new HashMap<>();
        Map<String, Integer> yellowCardsMap = new HashMap<>();
        Map<String, Integer> redCardsMap = new HashMap<>();

        Map<String, Map<String, MatchTracker>> clubPerformanceMap = new HashMap<>();
        Map<String, MatchTracker> playerTotalTracker = new HashMap<>();

        List<Match> sortedMatches = matches.stream().sorted(Comparator.comparing(Match::getCreatedAt).reversed()).toList();

        for (Match m : sortedMatches) {
            processMatchForFormAndStats(m, m.getHomeSide(), m.getAwaySide(), formMap, goalsMap, assistsMap, yellowCardsMap, redCardsMap, clubPerformanceMap, playerTotalTracker);
            processMatchForFormAndStats(m, m.getAwaySide(), m.getHomeSide(), formMap, goalsMap, assistsMap, yellowCardsMap, redCardsMap, clubPerformanceMap, playerTotalTracker);
        }

        Set<String> targetMatchIds = matches.stream()
                .map(Match::getId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());

        // Formy & ELO (max/min ELO liczone w zakresie analizowanego okresu)
        List<StatsDto.PlayerForm> forms =
                playersMap.values().stream().filter(p -> activePlayerIds.contains(p.getId())).map(p -> {
                    List<String> rawForm = formMap.getOrDefault(p.getId(), List.of());
                    List<String> last5 = rawForm.stream().limit(5).collect(Collectors.toList()); Collections.reverse(last5);
                    List<PlayerRatingHistory> playerHistory = ratingHistory.stream().filter(rh -> rh.getPlayerId().equals(p.getId())).toList();
                    List<PlayerRatingHistory> scopedHistory = targetMatchIds.isEmpty()
                            ? playerHistory
                            : playerHistory.stream()
                                    .filter(rh -> rh.getMatchId() == null || targetMatchIds.contains(rh.getMatchId()))
                                    .toList();
                    if (scopedHistory.isEmpty()) {
                        scopedHistory = playerHistory;
                    }
                    BigDecimal currentElo = playerHistory.isEmpty() ? BigDecimal.valueOf(1000) : playerHistory.get(playerHistory.size() - 1).getRatingAfter();
                    PlayerRatingHistory maxPoint = scopedHistory.stream()
                            .max(Comparator.comparing(PlayerRatingHistory::getRatingAfter)
                                    .thenComparing(PlayerRatingHistory::getEffectiveMatchAt, Comparator.nullsLast(Comparator.reverseOrder())))
                            .orElse(null);
                    PlayerRatingHistory minPoint = scopedHistory.stream()
                            .min(Comparator.comparing(PlayerRatingHistory::getRatingAfter)
                                    .thenComparing(PlayerRatingHistory::getEffectiveMatchAt, Comparator.nullsLast(Comparator.naturalOrder())))
                            .orElse(null);
                    return new StatsDto.PlayerForm(
                            p.getId(),
                            p.getAlias(),
                            last5,
                            currentElo,
                            maxPoint != null ? maxPoint.getRatingAfter() : BigDecimal.valueOf(1000),
                            maxPoint != null ? maxPoint.getEffectiveMatchAt() : null,
                            minPoint != null ? minPoint.getRatingAfter() : BigDecimal.valueOf(1000),
                            minPoint != null ? minPoint.getEffectiveMatchAt() : null
                    );
                }).filter(f -> !f.lastMatches().isEmpty()).toList();

        List<StatsDto.EloChartLine> eloChart = playersMap.values().stream()
                .filter(p -> activePlayerIds.contains(p.getId()))
                .map(p -> new StatsDto.EloChartLine(
                        p.getAlias(),
                        ratingHistory.stream()
                                .filter(rh -> rh.getPlayerId().equals(p.getId()))
                                .filter(rh -> !filterEloByTargetMatches || (!targetMatchIds.isEmpty() && rh.getMatchId() != null && targetMatchIds.contains(rh.getMatchId())))
                                .map(rh -> new StatsDto.EloPoint(rh.getEffectiveMatchAt(), rh.getRatingAfter()))
                                .toList()
                ))
                .filter(l -> !l.history().isEmpty())
                .toList();
        Map<String, Map<String, MatchTracker>> playedWith = new HashMap<>();
        Map<String, Map<String, MatchTracker>> playedAgainst = new HashMap<>();

        for (Match m : matches) {
            extractRelations(m.getHomeSide(), m.getHomeSide(), m.getAwaySide(), playedWith, true);
            extractRelations(m.getAwaySide(), m.getAwaySide(), m.getHomeSide(), playedWith, true);
            extractRelations(m.getHomeSide(), m.getHomeSide(), m.getAwaySide(), playedAgainst, false);
            extractRelations(m.getAwaySide(), m.getAwaySide(), m.getHomeSide(), playedAgainst, false);
        }

        // Filtrujemy relacje i dodajemy ULUBIONE KLUBY
        List<StatsDto.PlayerRelations> relations = playersMap.keySet().stream()
                .filter(activePlayerIds::contains)
                .map(pId -> {
                    // Budujemy listę ulubionych klubów gracza
                    List<StatsDto.FavoriteTeam> favTeams = clubPerformanceMap.getOrDefault(pId, Map.of()).entrySet().stream()
                            .map(e -> {
                                Team t = teamsMap.get(e.getKey());
                                String tId = t != null ? t.getId() : e.getKey();
                                String tName = t != null ? LeagueTeamAliasService.resolveDisplayName(t, leagueAliases) : "Nieznana";
                                Integer aId = t != null ? t.getAssetId() : null;
                                String lUrl = t != null ? t.getLogoUrl() : null;
                                TeamShieldDto shield = TeamShieldDto.fromTeam(t);
                                MatchTracker tr = e.getValue();
                                return new StatsDto.FavoriteTeam(tId, tName, aId, lUrl, shield, tr.getMatches(), tr.getWins(), tr.getGoalsFor(), tr.getGoalsAgainst());
                            })
                            .filter(ft -> !ft.teamName().toLowerCase().contains("nieznan"))
                            .sorted(Comparator.comparingInt(StatsDto.FavoriteTeam::matches).reversed())
                            .toList();

                    return new StatsDto.PlayerRelations(
                            pId,
                            playersMap.get(pId).getAlias(),
                            convertTrackerToRelations(playedWith.getOrDefault(pId, Map.of()), playersMap, activePlayerIds),
                            convertTrackerToRelations(playedAgainst.getOrDefault(pId, Map.of()), playersMap, activePlayerIds),
                            favTeams
                    );
                })
                .filter(r -> !r.playedWith().isEmpty() || !r.playedAgainst().isEmpty() || !r.favoriteTeams().isEmpty())
                .sorted(Comparator.comparing(StatsDto.PlayerRelations::alias))
                .toList();

        FunFactInput input = FunFactInput.builder()
                .playedWith(playedWith)
                .playedAgainst(playedAgainst)
                .yellowCardsMap(yellowCardsMap)
                .redCardsMap(redCardsMap)
                .assistsMap(assistsMap)
                .goalsMap(goalsMap)
                .clubPerformanceMap(clubPerformanceMap)
                .playerTotalTracker(playerTotalTracker)
                .playersMap(playersMap)
                .teamsMap(teamsMap)
                .activePlayerIds(activePlayerIds)
                .targetMatches(matches)          // <--- DODANO
                .ratingHistory(ratingHistory)    // <--- DODANO
                .build();

        List<FunFact> funFacts = funFactFactory.generateFunFacts(input);

        StatsDto.Leaderboards leaderboards = new StatsDto.Leaderboards(buildLeaderboard(goalsMap, playersMap, activePlayerIds), buildLeaderboard(assistsMap, playersMap, activePlayerIds), buildLeaderboard(yellowCardsMap, playersMap, activePlayerIds), buildLeaderboard(redCardsMap, playersMap, activePlayerIds));

        List<StatsDto.CompetitionTableEntry> table = buildCompetitionTable(matches, playersMap, activePlayerIds);

        return new StatsDto.Response(forms, eloChart, relations, funFacts, leaderboards, table);
    }

    private List<StatsDto.CompetitionTableEntry> buildCompetitionTable(
            List<Match> matches,
            Map<String, Player> playersMap,
            Set<String> activePlayerIds
    ) {
        if (matches == null || matches.isEmpty()) {
            return List.of();
        }
        Map<String, MatchTracker> trackers = new HashMap<>();
        for (Match m : matches) {
            if (!m.isFinished()) {
                continue;
            }
            accumulateTableSide(m.getHomeSide(), m.getAwaySide(), trackers);
            accumulateTableSide(m.getAwaySide(), m.getHomeSide(), trackers);
        }

        List<StatsDto.CompetitionTableEntry> unsorted = trackers.entrySet().stream()
                .filter(e -> activePlayerIds.isEmpty() || activePlayerIds.contains(e.getKey()))
                .filter(e -> e.getValue().getMatches() > 0)
                .map(e -> {
                    String pId = e.getKey();
                    Player p = playersMap.get(pId);
                    String alias = p != null && p.getAlias() != null ? p.getAlias() : "Nieznany";
                    String imageUrl = p != null ? p.getImageUrl() : null;
                    MatchTracker tr = e.getValue();
                    int points = tr.getWins() * 3 + tr.getDraws();
                    int gd = tr.getGoalsFor() - tr.getGoalsAgainst();
                    double winPct = computeWinPercentage(tr.getWins(), tr.getMatches());
                    return new StatsDto.CompetitionTableEntry(
                            0,
                            pId,
                            alias,
                            imageUrl,
                            tr.getMatches(),
                            tr.getWins(),
                            tr.getDraws(),
                            tr.getLosses(),
                            tr.getGoalsFor(),
                            tr.getGoalsAgainst(),
                            gd,
                            points,
                            winPct
                    );
                })
                .sorted(Comparator
                        .comparingInt(StatsDto.CompetitionTableEntry::points).reversed()
                        .thenComparing(Comparator.comparingInt(StatsDto.CompetitionTableEntry::goalDifference).reversed())
                        .thenComparing(Comparator.comparingInt(StatsDto.CompetitionTableEntry::goalsFor).reversed())
                        .thenComparing(Comparator.comparingInt(StatsDto.CompetitionTableEntry::wins).reversed())
                        .thenComparing(StatsDto.CompetitionTableEntry::alias, String.CASE_INSENSITIVE_ORDER))
                .toList();

        List<StatsDto.CompetitionTableEntry> ranked = new ArrayList<>(unsorted.size());
        for (int i = 0; i < unsorted.size(); i++) {
            StatsDto.CompetitionTableEntry row = unsorted.get(i);
            ranked.add(new StatsDto.CompetitionTableEntry(
                    i + 1,
                    row.playerId(),
                    row.alias(),
                    row.imageUrl(),
                    row.matchesPlayed(),
                    row.wins(),
                    row.draws(),
                    row.losses(),
                    row.goalsFor(),
                    row.goalsAgainst(),
                    row.goalDifference(),
                    row.points(),
                    row.winPercentage()
            ));
        }
        return ranked;
    }

    private void accumulateTableSide(Match.MatchSide side, Match.MatchSide oppSide, Map<String, MatchTracker> trackers) {
        if (side == null || side.getPlayers() == null || oppSide == null) {
            return;
        }
        boolean isWin = side.getGoals() > oppSide.getGoals();
        boolean isDraw = side.getGoals() == oppSide.getGoals();
        for (Match.PlayerStats ps : side.getPlayers()) {
            String pId = ps.getPlayerId();
            if (pId == null || pId.isBlank()) {
                continue;
            }
            trackers.computeIfAbsent(pId, k -> new MatchTracker())
                    .addMatch(isWin, isDraw, side.getGoals(), oppSide.getGoals());
        }
    }

    private void processMatchForFormAndStats(Match m, Match.MatchSide side, Match.MatchSide oppSide,
                                             Map<String, List<String>> formMap, Map<String, Integer> goals,
                                             Map<String, Integer> assists, Map<String, Integer> yellowCards, Map<String, Integer> redCards,
                                             Map<String, Map<String, MatchTracker>> clubPerformanceMap,
                                             Map<String, MatchTracker> playerTotalTracker) {
        boolean isWin = side.getGoals() > oppSide.getGoals();
        boolean isDraw = side.getGoals() == oppSide.getGoals();
        String result = isWin ? "W" : (side.getGoals() == oppSide.getGoals() ? "D" : "L");
        String teamId = side.getTeamId() != null ? side.getTeamId() : "unknown"; // ZMIANA: używamy ID, a nie String name

        boolean individualEligible = StatsCutoffConstants.isIndividualStatsEligible(m.getCreatedAt());

        if (side.getPlayers() != null) {
            for (Match.PlayerStats ps : side.getPlayers()) {
                String pId = ps.getPlayerId();
                formMap.computeIfAbsent(pId, k -> new ArrayList<>()).add(result);
                if (individualEligible) {
                    goals.merge(pId, ps.getGoals(), Integer::sum);
                    assists.merge(pId, ps.getAssists(), Integer::sum);
                    yellowCards.merge(pId, ps.getYellowCards(), Integer::sum);
                    redCards.merge(pId, ps.getRedCards(), Integer::sum);
                }

                clubPerformanceMap.computeIfAbsent(pId, k -> new HashMap<>())
                        .computeIfAbsent(teamId, k -> new MatchTracker())
                        .addMatch(isWin, isDraw,side.getGoals(), oppSide.getGoals());

                playerTotalTracker.computeIfAbsent(pId, k -> new MatchTracker())
                        .addMatch(isWin, isDraw,side.getGoals(), oppSide.getGoals());
            }
        }
    }

    private void extractRelations(Match.MatchSide side, Match.MatchSide mySide, Match.MatchSide oppSide,
                                  Map<String, Map<String, MatchTracker>> relationsMap, boolean isPartner) {
        if (side == null || side.getPlayers() == null) return;
        boolean isWin = mySide.getGoals() > oppSide.getGoals();
        boolean isDraw = mySide.getGoals() == oppSide.getGoals(); // NOWE: wyliczenie remisu

        for (Match.PlayerStats ps : side.getPlayers()) {
            String pId = ps.getPlayerId();
            Map<String, MatchTracker> subMap = relationsMap.computeIfAbsent(pId, k -> new HashMap<>());

            if (isPartner) {
                for (Match.PlayerStats partnerPs : side.getPlayers()) {
                    String partnerId = partnerPs.getPlayerId();
                    if (pId.equals(partnerId)) continue;
                    subMap.computeIfAbsent(partnerId, k -> new MatchTracker())
                            .addMatch(isWin, isDraw, mySide.getGoals(), oppSide.getGoals()); // Zmiana: przekazujemy isDraw
                }
            } else {
                for (Match.PlayerStats oppPs : oppSide.getPlayers()) {
                    String oppId = oppPs.getPlayerId();
                    subMap.computeIfAbsent(oppId, k -> new MatchTracker())
                            .addMatch(isWin, isDraw, mySide.getGoals(), oppSide.getGoals()); // Zmiana: przekazujemy isDraw
                }
            }
        }
    }

    private List<StatsDto.Relation> convertTrackerToRelations(Map<String, MatchTracker> map, Map<String, Player> playersMap, Set<String> activePlayerIds) {
        return map.entrySet().stream()
                .filter(e -> activePlayerIds.contains(e.getKey()))
                .map(e -> {
                    String alias = playersMap.containsKey(e.getKey()) ? playersMap.get(e.getKey()).getAlias() : "Nieznany";
                    MatchTracker tr = e.getValue();
                    // Zmiana: przekazujemy tr.getDraws() oraz tr.getLosses()
                    return new StatsDto.Relation(
                            alias,
                            tr.getMatches(),
                            tr.getWins(),
                            tr.getDraws(),
                            tr.getLosses(),
                            tr.getGoalsFor(),
                            tr.getGoalsAgainst()
                    );
                })
                .sorted((a, b) -> Integer.compare(b.matches(), a.matches()))
                .toList();
    }

    private List<StatsDto.LeaderboardEntry> buildLeaderboard(Map<String, Integer> dataMap, Map<String, Player> playersMap, Set<String> activePlayerIds) {
        return dataMap.entrySet().stream()
                .filter(e -> activePlayerIds.contains(e.getKey()) && e.getValue() > 0) // Wywalamy tych, co mają 0 (nie ma sensu ich wyświetlać)
                .map(e -> new StatsDto.LeaderboardEntry(
                        playersMap.containsKey(e.getKey()) ? playersMap.get(e.getKey()).getAlias() : "Nieznany",
                        e.getValue()
                ))
                // Sortowanie malejąco, a w przypadku remisu - alfabetycznie po nicku
                .sorted(Comparator.comparingInt(StatsDto.LeaderboardEntry::value).reversed()
                        .thenComparing(StatsDto.LeaderboardEntry::alias))
                .toList();
    }

    @Cacheable(
            value = "stats",
            key = "'elo-timeline-' + #leagueId + '-' + (#competitionType != null ? #competitionType.toUpperCase() : 'ALL') + '-' + (#matchFormat != null ? #matchFormat.toUpperCase() : 'TWO_VS_TWO')"
    )
    public StatsDto.EloTimelineResponse generateEloTimeline(
            String leagueId,
            String competitionType,
            String matchFormat
    ) {
        String normalizedCompetitionType = normalizeCompetitionType(competitionType);
        String normalizedMatchFormat = normalizeMatchFormatFilter(matchFormat);
        String targetFormat = "ALL".equals(normalizedMatchFormat)
                ? LeagueMatchFormat.DEFAULT.name()
                : normalizedMatchFormat;

        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        List<Season> leagueSeasons = seasonRepository.findByLeagueId(leagueId);
        Map<String, Season> seasonsById = leagueSeasons.stream()
                .filter(s -> s.getId() != null)
                .collect(Collectors.toMap(Season::getId, s -> s, (a, b) -> a));

        Set<String> allowedSeasonIds = leagueSeasons.stream()
                .filter(s -> matchesCompetitionType(s, normalizedCompetitionType))
                .map(Season::getId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());

        Set<String> allowedMatchIds = new HashSet<>();
        Map<String, String> matchToSeasonId = new HashMap<>();
        for (Match m : matchRepository.findByLeagueIdAndFinished(leagueId, true)) {
            if (!m.isFinished() || m.getId() == null) {
                continue;
            }
            String fmt = resolveMatchFormat(m, seasonsById);
            if (!targetFormat.equals(fmt)) {
                continue;
            }
            if (!"ALL".equals(normalizedCompetitionType)
                    && (m.getSeasonId() == null || !allowedSeasonIds.contains(m.getSeasonId()))) {
                continue;
            }
            allowedMatchIds.add(m.getId());
            if (m.getSeasonId() != null) {
                matchToSeasonId.put(m.getId(), m.getSeasonId());
            }
        }

        List<PlayerRatingHistory> history = ratingHistoryRepository.findByLeagueIdOrderByLastMatchAtAsc(leagueId).stream()
                .filter(rh -> targetFormat.equals(rh.getEffectiveMatchFormat()))
                .filter(rh -> "ALL".equals(normalizedCompetitionType)
                        || (rh.getMatchId() != null && allowedMatchIds.contains(rh.getMatchId())))
                .filter(rh -> rh.getPlayerId() != null && rh.getRatingAfter() != null)
                .toList();

        Map<String, List<StatsDto.EloTimelinePoint>> pointsByPlayer = new LinkedHashMap<>();
        Map<String, LocalDateTime> seasonFirstMatchAt = new HashMap<>();

        for (PlayerRatingHistory rh : history) {
            String sId = rh.getMatchId() != null ? matchToSeasonId.get(rh.getMatchId()) : null;
            LocalDateTime pointDate = rh.getEffectiveMatchAt();
            if (sId != null && pointDate != null) {
                seasonFirstMatchAt.merge(sId, pointDate, (a, b) -> a.isBefore(b) ? a : b);
            }
            pointsByPlayer
                    .computeIfAbsent(rh.getPlayerId(), k -> new ArrayList<>())
                    .add(new StatsDto.EloTimelinePoint(
                            pointDate,
                            rh.getRatingAfter(),
                            rh.getRatingBefore(),
                            sId,
                            rh.getMatchId()
                    ));
        }

        List<StatsDto.EloTimelineLine> lines = pointsByPlayer.entrySet().stream()
                .filter(e -> !e.getValue().isEmpty())
                .map(e -> {
                    Player p = playersMap.get(e.getKey());
                    String alias = (p != null && p.getAlias() != null) ? p.getAlias() : "Nieznany";
                    String imageUrl = p != null ? p.getImageUrl() : null;
                    List<StatsDto.EloTimelinePoint> sortedPts = e.getValue().stream()
                            .sorted(Comparator.comparing(
                                    StatsDto.EloTimelinePoint::date,
                                    Comparator.nullsLast(Comparator.naturalOrder())
                            ))
                            .toList();
                    return new StatsDto.EloTimelineLine(e.getKey(), alias, imageUrl, sortedPts);
                })
                .sorted(Comparator.comparing(
                        line -> line.points().getLast().elo(),
                        Comparator.reverseOrder()
                ))
                .toList();

        List<StatsDto.EloTimelineSeason> seasons = seasonFirstMatchAt.keySet().stream()
                .map(seasonsById::get)
                .filter(Objects::nonNull)
                .sorted(Comparator
                        .comparing(Season::getStartDate, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(s -> seasonFirstMatchAt.get(s.getId()), Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Season::getName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .map(s -> new StatsDto.EloTimelineSeason(
                        s.getId(),
                        s.getName() != null ? s.getName() : "Sezon",
                        s.getEffectiveCompetitionType(),
                        s.getStatus(),
                        seasonFirstMatchAt.get(s.getId())
                ))
                .toList();

        return new StatsDto.EloTimelineResponse(
                leagueId,
                normalizedCompetitionType,
                targetFormat,
                seasons,
                lines
        );
    }
}
