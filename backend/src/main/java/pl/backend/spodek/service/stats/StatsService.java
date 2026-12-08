package pl.backend.spodek.service.stats;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.FunFact;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.dto.StatsDto;
import pl.backend.spodek.dto.TeamShieldDto;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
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
    private final AdminService adminService;
    private final PlayerRatingHistoryRepository ratingHistoryRepository;
    private final FunFactFactory funFactFactory;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final LeagueAccessService accessService;

    @Cacheable(value = "stats", key = "#leagueId.concat('-').concat(#seasonId).concat('-').concat(#scope)")
    public StatsDto.Response generateFullStats(String leagueId, String seasonId, String scope) {
        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(leagueId);

        List<Match> leagueMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true);
        List<PlayerRatingHistory> ratingHistory = ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc(leagueId);
        List<Match> seasonMatches = matchRepository.findBySeasonIdAndFinished(seasonId, true);

        // Aktywni gracze ZAWSZE bazują na obecnym sezonie, aby nie pokazywać "duchów" w historii
        Set<String> activePlayerIds = seasonMatches.stream()
                .flatMap(m -> Stream.concat(
                        (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null ? m.getHomeSide().getPlayers() : List.<Match.PlayerStats>of()).stream(),
                        (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null ? m.getAwaySide().getPlayers() : List.<Match.PlayerStats>of()).stream()
                ))
                .map(Match.PlayerStats::getPlayerId)
                .collect(Collectors.toSet());

        // Logika wyboru meczów do statystyk na podstawie zakresu
        List<Match> targetMatches = "ALL_TIME".equalsIgnoreCase(scope) ? leagueMatches : seasonMatches;

        return buildScopeStats(targetMatches, playersMap, teamsMap, leagueAliases, ratingHistory, activePlayerIds);
    }

    @Cacheable(value = "stats", key = "'milestones-' + #leagueId + '-' + (#seasonId != null && !#seasonId.isBlank() ? #seasonId : 'all')")
    public StatsDto.LeagueMilestonesResponse generateLeagueMilestones(String leagueId, String seasonId) {
        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        List<Match> finishedMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true);
        if (finishedMatches.isEmpty()) {
            return new StatsDto.LeagueMilestonesResponse(List.of(), List.of(), List.of(), List.of());
        }

        List<Match> sortedMatches = finishedMatches.stream()
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Match::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        Map<String, MilestonePlayerState> states = new LinkedHashMap<>();
        List<StatsDto.AchievedMilestone> achievedInSeason = new ArrayList<>();
        boolean filterSeason = seasonId != null && !seasonId.isBlank();

        for (Match m : sortedMatches) {
            boolean inTargetSeason = filterSeason && seasonId.equals(m.getSeasonId());
            int homeGoals = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int awayGoals = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

            processMilestoneSide(m.getHomeSide(), homeGoals > awayGoals, homeGoals == awayGoals, m, inTargetSeason, playersMap, states, achievedInSeason);
            processMilestoneSide(m.getAwaySide(), awayGoals > homeGoals, homeGoals == awayGoals, m, inTargetSeason, playersMap, states, achievedInSeason);
        }

        achievedInSeason.sort(
                Comparator.comparing(StatsDto.AchievedMilestone::achievedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Comparator.comparingInt(StatsDto.AchievedMilestone::threshold).reversed())
                        .thenComparing(StatsDto.AchievedMilestone::playerAlias, String.CASE_INSENSITIVE_ORDER)
        );

        List<StatsDto.UpcomingMilestone> allCandidates = new ArrayList<>();
        List<StatsDto.ActiveStreak> activeStreaks = new ArrayList<>();
        List<StatsDto.LeagueAnniversary> anniversaries = new ArrayList<>();
        LocalDate today = LocalDate.now();

        for (Map.Entry<String, MilestonePlayerState> entry : states.entrySet()) {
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

        List<StatsDto.UpcomingMilestone> upcoming = allCandidates.stream()
                .filter(u -> u.remaining() <= 3 || (u.nextThreshold() >= 50 && u.remaining() <= 5) || u.progressPercent() >= 90.0)
                .sorted(upcomingComparator)
                .limit(20)
                .toList();

        if (upcoming.isEmpty()) {
            upcoming = allCandidates.stream()
                    .filter(u -> u.progressPercent() >= 50.0)
                    .sorted(upcomingComparator)
                    .limit(8)
                    .toList();
        }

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

        return new StatsDto.LeagueMilestonesResponse(upcoming, achievedInSeason, activeStreaks, anniversaries);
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

    private static class MilestonePlayerState {
        int matches;
        int wins;
        int goals;
        int assists;
        int curWin;
        int curUnbeaten;
        int curScoring;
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

        boolean inLeagueMatches = leagueMatches.stream().anyMatch(m -> findPlayerInMatch(m, playerId) != null);
        if (!inLeagueMatches) {
            boolean inLeagueRoster = leagueRepository.findById(leagueId)
                    .map(l -> l.getRosterPlayerIdsSafe().contains(playerId))
                    .orElse(false);
            boolean isOwnProfile = currentUser != null && currentUser.getId() != null
                    && currentUser.getId().equals(player.getUserId());
            if (!inLeagueRoster && !isOwnProfile) {
                throw new AccessDeniedException("Gracz nie należy do tej ligi");
            }
        }

        List<PlayerRatingHistory> ratingHistory = ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc(leagueId);
        BigDecimal currentElo = ratingHistory.stream()
                .filter(r -> playerId.equals(r.getPlayerId()))
                .reduce((first, second) -> second)
                .map(PlayerRatingHistory::getRatingAfter)
                .orElse(BigDecimal.valueOf(1000));

        MatchMetricsSummary leagueSummary = computeMatchMetricsSummary(leagueMatches, playerId);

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
                globalSummary.braceStreak()
        );

        return new StatsDto.PlayerProfileStatsResponse(
                player.getId(),
                leagueId,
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
                currentElo,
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
                globalStats
        );
    }

    private MatchMetricsSummary computeMatchMetricsSummary(List<Match> sortedMatches, String playerId) {
        int matchesPlayed = 0, wins = 0, draws = 0, losses = 0;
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
            LocalDateTime ts = m.getCreatedAt();
            lastMatchAt = ts;

            Match.PlayerStats ps = matchView.stats();
            goals += ps.getGoals();
            ownGoals += ps.getOwnGoals();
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

            if (matchView.conceded() == 0) {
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
                matchesPlayed, wins, draws, losses, goals, ownGoals, assists, yellowCards, redCards, hattricks,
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

        Map<String, League> visibleLeaguesMap = new LinkedHashMap<>();
        for (League l : leagueRepository.findAll()) {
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
            int wins,
            int draws,
            int losses,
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
                    new StatsDto.PlayerCareerTotals(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.0, 0.0, BigDecimal.valueOf(1000), 0, 0),
                    List.of(),
                    List.of(),
                    List.of()
            );
        }

        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, Season> seasonsMap = seasonRepository.findAll().stream()
                .collect(Collectors.toMap(Season::getId, s -> s, (a, b) -> a));

        Set<String> leagueIdsPlayed = finishedMatches.stream()
                .map(Match::getLeagueId)
                .collect(Collectors.toCollection(LinkedHashSet::new));

        Map<String, Map<String, PlayerRatingHistory>> ratingByLeagueAndMatch = new HashMap<>();
        Map<String, BigDecimal> currentEloByLeague = new HashMap<>();
        Map<String, Map<String, BigDecimal>> allPlayersLatestEloByLeague = new HashMap<>();
        Map<String, Map<String, Map<String, BigDecimal>>> allPlayersEloByMatchByLeague = new HashMap<>();
        Map<String, Map<String, String>> aliasesByLeague = new HashMap<>();

        for (String lId : leagueIdsPlayed) {
            List<PlayerRatingHistory> hist = ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc(lId);
            Map<String, PlayerRatingHistory> byMatch = new HashMap<>();
            Map<String, BigDecimal> latestByPlayer = new HashMap<>();
            Map<String, Map<String, BigDecimal>> eloByMatchAll = new HashMap<>();
            BigDecimal lastElo = BigDecimal.valueOf(1000);
            for (PlayerRatingHistory rh : hist) {
                if (rh.getPlayerId() != null && rh.getRatingAfter() != null) {
                    latestByPlayer.put(rh.getPlayerId(), rh.getRatingAfter());
                    if (rh.getMatchId() != null) {
                        eloByMatchAll.computeIfAbsent(rh.getMatchId(), k -> new HashMap<>())
                                .put(rh.getPlayerId(), rh.getRatingAfter());
                    }
                }
                if (playerId.equals(rh.getPlayerId())) {
                    if (rh.getMatchId() != null) {
                        byMatch.put(rh.getMatchId(), rh);
                    }
                    if (rh.getRatingAfter() != null) {
                        lastElo = rh.getRatingAfter();
                    }
                }
            }
            ratingByLeagueAndMatch.put(lId, byMatch);
            currentEloByLeague.put(lId, lastElo);
            allPlayersLatestEloByLeague.put(lId, latestByPlayer);
            allPlayersEloByMatchByLeague.put(lId, eloByMatchAll);
            aliasesByLeague.put(lId, leagueTeamAliasService.getAliasMap(lId));
        }

        Map<String, CareerAccumulator> leagueTotals = new LinkedHashMap<>();
        Map<String, Map<String, CareerAccumulator>> seasonTotals = new LinkedHashMap<>();
        Map<String, BigDecimal> seasonEndElo = new HashMap<>();
        Map<String, MatchTracker> clubCareerTracker = new HashMap<>();

        int totalWins = 0, totalDraws = 0, totalLosses = 0;
        int totalGoals = 0, totalAssists = 0, totalOwnGoals = 0, totalYellow = 0, totalRed = 0;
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
                totalWins++;
                curWin++; bestWin = Math.max(bestWin, curWin);
                curUnbeaten++; bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
            } else if (draw) {
                totalDraws++;
                curWin = 0;
                curUnbeaten++; bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
            } else {
                totalLosses++;
                curWin = 0;
                curUnbeaten = 0;
            }

            totalGoals += ps.getGoals();
            totalAssists += ps.getAssists();
            totalOwnGoals += ps.getOwnGoals();
            totalYellow += ps.getYellowCards();
            totalRed += ps.getRedCards();

            leagueTotals.computeIfAbsent(lId, k -> new CareerAccumulator())
                    .add(win, draw, ps);
            seasonTotals.computeIfAbsent(lId, k -> new LinkedHashMap<>())
                    .computeIfAbsent(sId, k -> new CareerAccumulator())
                    .add(win, draw, ps);

            PlayerRatingHistory rh = ratingByLeagueAndMatch.getOrDefault(lId, Map.of()).get(m.getId());
            if (rh != null && rh.getRatingAfter() != null) {
                seasonEndElo.put(sId, rh.getRatingAfter());
            }

            if (mv.playerTeamId() != null && !mv.playerTeamId().isBlank()) {
                clubCareerTracker.computeIfAbsent(mv.playerTeamId(), k -> new MatchTracker())
                        .addMatch(win, draw, mv.scored(), mv.conceded());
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
                                        matchRepository.findBySeasonIdAndFinished(id, true),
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
                            List<Match> cupMatches = matchRepository.findBySeasonIdAndFinished(id, true).stream()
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
                        seasonEndElo.getOrDefault(sId, currentEloByLeague.getOrDefault(lId, BigDecimal.valueOf(1000))),
                        rank,
                        qualified,
                        minMatchesRequired
                ));
            }
            seasonStatsList.sort(Comparator.comparing(StatsDto.PlayerSeasonCareerStats::startDate,
                    Comparator.nullsLast(Comparator.reverseOrder())));
            totalSeasonsCount += seasonStatsList.size();
            totalSeasonTitlesCount += leagueSeasonTitles;
            totalCupTitlesCount += leagueCupTitles;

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
                    seasonStatsList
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
                    mv.stats().getGoals(),
                    mv.stats().getAssists(),
                    mv.stats().getOwnGoals(),
                    mv.stats().getYellowCards(),
                    mv.stats().getRedCards(),
                    eloAfter,
                    eloDelta,
                    teammateAliases,
                    opponentAliases
            ));
        }

        int totalMatches = finishedMatches.size();
        BigDecimal highestElo = currentEloByLeague.values().stream()
                .max(BigDecimal::compareTo)
                .orElse(BigDecimal.valueOf(1000));

        List<FunFact> careerFacts = buildCareerFunFacts(
                player,
                leaguesList,
                clubCareerTracker,
                teamsMap,
                totalMatches,
                totalGoals,
                totalAssists,
                bestWin,
                bestUnbeaten,
                finishedMatches,
                playersMap
        );

        return new StatsDto.PlayerCareerStatsResponse(
                player.getId(),
                player.getAlias(),
                player.getImageUrl(),
                ownedByCurrentUser,
                new StatsDto.PlayerCareerTotals(
                        leaguesList.size(),
                        totalSeasonsCount,
                        totalMatches,
                        totalWins,
                        totalDraws,
                        totalLosses,
                        totalGoals,
                        totalAssists,
                        totalOwnGoals,
                        totalYellow,
                        totalRed,
                        computeWinRatio(totalWins, totalDraws, totalMatches),
                        computeWinPercentage(totalWins, totalMatches),
                        highestElo,
                        totalSeasonTitlesCount,
                        totalCupTitlesCount
                ),
                leaguesList,
                recentMatches,
                careerFacts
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
            int totalMatches,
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
                            "Ulubiony klub kariery",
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
                    "Seria na fali",
                    "Rekordowe passy bez porażki i zwycięstw z rzędu.",
                    "🔥",
                    List.of(
                            new FunFact.FunFactItem("Wygrane z rzędu", String.valueOf(bestWinStreak)),
                            new FunFact.FunFactItem("Bez porażki", String.valueOf(bestUnbeatenStreak))
                    )
            ));
        }

        if (totalMatches > 0) {
            double contribPerMatch = (double) (totalGoals + totalAssists) / totalMatches;
            facts.add(new FunFact(
                    "Wkład w grę (G+A)",
                    "Łączna liczba bramek i asyst na przestrzeni całej kariery.",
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
                            "Zgrany duet",
                            "Partner, z którym " + player.getAlias() + " grał najczęściej w jednej drużynie.",
                            "🤝",
                            List.of(new FunFact.FunFactItem(
                                    partnerAlias,
                                    tr.getMatches() + " m. (" + tr.getWins() + " zw.)"
                            ))
                    ));
                });

        return facts;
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
        int matches, wins, draws, losses, goals, assists, ownGoals, yellowCards, redCards;

        void add(boolean win, boolean draw, Match.PlayerStats ps) {
            matches++;
            if (win) wins++;
            else if (draw) draws++;
            else losses++;
            goals += ps.getGoals();
            assists += ps.getAssists();
            ownGoals += ps.getOwnGoals();
            yellowCards += ps.getYellowCards();
            redCards += ps.getRedCards();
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
                                              Set<String> activePlayerIds) {
        if (matches.isEmpty()) {
            return new StatsDto.Response(List.of(), List.of(), List.of(), List.of(), new StatsDto.Leaderboards(List.of(), List.of(), List.of(), List.of()));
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
                    PlayerRatingHistory maxPoint = scopedHistory.stream().max(Comparator.comparing(PlayerRatingHistory::getRatingAfter).thenComparing(PlayerRatingHistory::getCreatedAt, Comparator.reverseOrder())).orElse(null);
                    PlayerRatingHistory minPoint = scopedHistory.stream().min(Comparator.comparing(PlayerRatingHistory::getRatingAfter).thenComparing(PlayerRatingHistory::getCreatedAt)).orElse(null);
                    return new StatsDto.PlayerForm(p.getId(), p.getAlias(), last5, currentElo, maxPoint != null ? maxPoint.getRatingAfter() : BigDecimal.valueOf(1000), maxPoint != null ? maxPoint.getCreatedAt() : null, minPoint != null ? minPoint.getRatingAfter() : BigDecimal.valueOf(1000), minPoint != null ? minPoint.getCreatedAt() : null);
                }).filter(f -> !f.lastMatches().isEmpty()).toList();

        List<StatsDto.EloChartLine> eloChart = playersMap.values().stream().filter(p -> activePlayerIds.contains(p.getId())).map(p -> new StatsDto.EloChartLine(p.getAlias(), ratingHistory.stream().filter(rh -> rh.getPlayerId().equals(p.getId())).map(rh -> new StatsDto.EloPoint(rh.getCreatedAt(), rh.getRatingAfter())).toList())).filter(l -> !l.history().isEmpty()).toList();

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

        return new StatsDto.Response(forms, eloChart, relations, funFacts, leaderboards);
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

        if (side.getPlayers() != null) {
            for (Match.PlayerStats ps : side.getPlayers()) {
                String pId = ps.getPlayerId();
                formMap.computeIfAbsent(pId, k -> new ArrayList<>()).add(result);
                goals.merge(pId, ps.getGoals(), Integer::sum); assists.merge(pId, ps.getAssists(), Integer::sum);
                yellowCards.merge(pId, ps.getYellowCards(), Integer::sum); redCards.merge(pId, ps.getRedCards(), Integer::sum);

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
}
