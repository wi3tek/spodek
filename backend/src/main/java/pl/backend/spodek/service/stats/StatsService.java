package pl.backend.spodek.service.stats;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.FunFact;
import pl.backend.spodek.dto.StatsDto;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.service.AdminService;
import pl.backend.spodek.service.LeagueTeamAliasService;
import pl.backend.spodek.service.stats.model.MatchTracker;

import java.math.BigDecimal;
import java.time.LocalDateTime;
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

    @Cacheable(value = "stats", key = "#leagueId.concat('-').concat(#seasonId).concat('-').concat(#scope)")
    public StatsDto.Response generateFullStats(String leagueId, String seasonId, String scope) {
        Map<String, Player> playersMap = adminService.getPlayersMap();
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

    @Cacheable(value = "playerProfileStats", key = "#leagueId + '-' + #playerId")
    public StatsDto.PlayerProfileStatsResponse generatePlayerProfileStats(String leagueId, String playerId) {
        Player player = adminService.getPlayersMap().get(playerId);
        if (player == null) {
            throw new NoSuchElementException("Gracz nie istnieje: " + playerId);
        }

        List<Match> leagueMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        List<PlayerRatingHistory> ratingHistory = ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc(leagueId);
        BigDecimal currentElo = ratingHistory.stream()
                .filter(r -> playerId.equals(r.getPlayerId()))
                .reduce((first, second) -> second)
                .map(PlayerRatingHistory::getRatingAfter)
                .orElse(BigDecimal.valueOf(1000));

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

        for (Match m : leagueMatches) {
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

        return new StatsDto.PlayerProfileStatsResponse(
                player.getId(),
                leagueId,
                player.getAlias(),
                player.getImageUrl(),
                matchesPlayed,
                wins,
                draws,
                losses,
                goals,
                ownGoals,
                assists,
                yellowCards,
                redCards,
                hattricks,
                currentElo,
                lastMatchAt,
                lastWinAt,
                lastDrawAt,
                lastLossAt,
                lastGoalAt,
                lastAssistAt,
                lastHattrickAt,
                new StatsDto.StreakMetric(curWin, bestWin),
                new StatsDto.StreakMetric(curUnbeaten, bestUnbeaten),
                new StatsDto.StreakMetric(curDraw, bestDraw),
                new StatsDto.StreakMetric(curLoss, bestLoss),
                new StatsDto.StreakMetric(curClean, bestClean),
                new StatsDto.StreakMetric(curGoal, bestGoal),
                new StatsDto.StreakMetric(curBrace, bestBrace)
        );
    }

    private PlayerMatchView findPlayerInMatch(Match m, String playerId) {
        if (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null && m.getAwaySide() != null) {
            for (Match.PlayerStats ps : m.getHomeSide().getPlayers()) {
                if (playerId.equals(ps.getPlayerId())) {
                    return new PlayerMatchView(ps, m.getHomeSide().getGoals(), m.getAwaySide().getGoals());
                }
            }
        }
        if (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null && m.getHomeSide() != null) {
            for (Match.PlayerStats ps : m.getAwaySide().getPlayers()) {
                if (playerId.equals(ps.getPlayerId())) {
                    return new PlayerMatchView(ps, m.getAwaySide().getGoals(), m.getHomeSide().getGoals());
                }
            }
        }
        return null;
    }

    private record PlayerMatchView(Match.PlayerStats stats, int scored, int conceded) {}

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

        // Formy & ELO (jak dotychczas, bez zmian w samej iteracji)
        List<StatsDto.PlayerForm> forms = // ... (ten fragment zostaje dokładnie jak miałeś)
                // PONIŻEJ TYLKO ŻEBY SIĘ KOMPILOWAŁO W PRZYKŁADZIE, zostaw to co miałeś w tej sekcji:
                playersMap.values().stream().filter(p -> activePlayerIds.contains(p.getId())).map(p -> {
                    List<String> rawForm = formMap.getOrDefault(p.getId(), List.of());
                    List<String> last5 = rawForm.stream().limit(5).collect(Collectors.toList()); Collections.reverse(last5);
                    List<PlayerRatingHistory> playerHistory = ratingHistory.stream().filter(rh -> rh.getPlayerId().equals(p.getId())).toList();
                    BigDecimal currentElo = playerHistory.isEmpty() ? BigDecimal.valueOf(1000) : playerHistory.get(playerHistory.size() - 1).getRatingAfter();
                    PlayerRatingHistory maxPoint = playerHistory.stream().max(Comparator.comparing(PlayerRatingHistory::getRatingAfter).thenComparing(PlayerRatingHistory::getCreatedAt, Comparator.reverseOrder())).orElse(null);
                    PlayerRatingHistory minPoint = playerHistory.stream().min(Comparator.comparing(PlayerRatingHistory::getRatingAfter).thenComparing(PlayerRatingHistory::getCreatedAt)).orElse(null);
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
                                String tName = t != null ? LeagueTeamAliasService.resolveDisplayName(t, leagueAliases) : "Nieznana";
                                Integer aId = t != null ? t.getAssetId() : null;
                                String lUrl = t != null ? t.getLogoUrl() : null;
                                MatchTracker tr = e.getValue();
                                return new StatsDto.FavoriteTeam(tName, aId, lUrl, tr.getMatches(), tr.getWins(), tr.getGoalsFor(), tr.getGoalsAgainst());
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
