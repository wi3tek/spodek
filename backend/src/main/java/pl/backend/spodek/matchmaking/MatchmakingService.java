package pl.backend.spodek.matchmaking;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.MatchmakingDto;
import pl.backend.spodek.matchmaking.model.MatchContext;
import pl.backend.spodek.matchmaking.model.PlayerContext;
import pl.backend.spodek.matchmaking.model.RuleResult;
import pl.backend.spodek.matchmaking.rules.MatchScoringRule;
import pl.backend.spodek.model.LeagueMatchFormat;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Silnik dobierania składów 2v2:
 * generuje wszystkie możliwe kombinacje czwórek z obecnych graczy i ocenia je przez reguły
 * (sprawiedliwa rotacja z ławką, głód gry, powtarzalność par w kolejce/sezonie oraz balans efektywnego ELO).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class MatchmakingService {

    private static final int MAX_SUGGESTIONS = 15;

    private final MatchRepository matchRepository;
    private final PlayerRepository playerRepository;
    private final pl.backend.spodek.repository.LeaguePlayerAliasRepository leaguePlayerAliasRepository;
    private final MatchweekRepository matchweekRepository;
    private final SeasonRepository seasonRepository;
    private final MongoTemplate mongoTemplate;

    // WSTRZYKNIĘTE KONFIGURACJE I REGUŁY
    private final MatchmakingProperties matchmakingProperties;
    private final RatingProperties ratingProperties;
    private final List<MatchScoringRule> scoringRules;

    public List<MatchmakingDto.Suggestion> generateSuggestions(MatchmakingDto.Request request) {
        log.info("Rozpoczynam przygotowanie sugerowanych meczów. Sezon: {}, Kolejka: {}", request.seasonId(),
                request.matchweek());

        Season season = seasonRepository.findById(request.seasonId()).orElse(null);
        LeagueMatchFormat effectiveFormat = season != null ? season.getEffectiveMatchFormat() : LeagueMatchFormat.TWO_VS_TWO;
        int minPlayersRequired = effectiveFormat == LeagueMatchFormat.ONE_VS_ONE ? 2 : 4;

        Optional<Matchweek> matchweekOpt = matchweekRepository.findBySeasonIdAndMatchweek(request.seasonId(), request.matchweek());
        if (matchweekOpt.isEmpty() || matchweekOpt.get().getPresentPlayerIds().size() < minPlayersRequired) {
            log.warn("Za mało graczy na kanapie do stworzenia meczu!");
            return Collections.emptyList();
        }

        String leagueId = season != null ? season.getLeagueId() : null;
        String effectiveMode = resolveMode(request.modeOverride(), season);

        List<String> presentIds = matchweekOpt.get().getPresentPlayerIds();
        List<Match> seasonMatches = matchRepository.findBySeasonIdOrderByCreatedAtDesc(request.seasonId());
        List<Match> matchesToday = seasonMatches.stream()
                .filter(m -> m.getMatchweek() == request.matchweek())
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        if (leagueId == null && !matchesToday.isEmpty()) {
            leagueId = matchesToday.getFirst().getLeagueId();
        }

        List<Match> inProgressMatches = leagueId != null
                ? matchRepository.findByLeagueIdAndFinished(leagueId, false)
                : seasonMatches.stream().filter(m -> !m.isFinished()).toList();
        Set<String> busyPlayerIds = new HashSet<>();
        for (Match live : inProgressMatches) {
            busyPlayerIds.addAll(extractIds(live.getHomeSide()));
            busyPlayerIds.addAll(extractIds(live.getAwaySide()));
        }

        List<String> availablePresentIds = presentIds.stream()
                .distinct()
                .filter(id -> !busyPlayerIds.contains(id))
                .toList();
        if (availablePresentIds.size() < minPlayersRequired) {
            return Collections.emptyList();
        }

        List<String> distinctIds = availablePresentIds.stream().limit(24).toList();
        if (availablePresentIds.size() > 24) {
            log.warn("Ograniczono pulę graczy do 24 w celu uniknięcia nadmiernej złożoności kombinatorycznej.");
        }

        Map<String, PlayerContext> contextMap = buildPlayerContexts(
                distinctIds, matchesToday, seasonMatches, leagueId, request.matchweek(), effectiveMode, effectiveFormat
        );
        List<String> activeIds = distinctIds.stream().filter(contextMap::containsKey).toList();
        int n = activeIds.size();
        if (n < minPlayersRequired) {
            return Collections.emptyList();
        }

        PlayerContext[] activeCtx = new PlayerContext[n];
        for (int i = 0; i < n; i++) {
            activeCtx[i] = contextMap.get(activeIds.get(i));
        }

        PriorityQueue<EvaluatedMatch> topMatches = new PriorityQueue<>(
                MAX_SUGGESTIONS + 1,
                Comparator.comparingDouble(EvaluatedMatch::getPenaltyScore)
                        .thenComparingLong(EvaluatedMatch::getOrder)
                        .reversed()
        );
        List<String> benchIds = new ArrayList<>(Math.max(0, n - minPlayersRequired));
        List<String> reasonsBuffer = new ArrayList<>(scoringRules.size());
        long order = 0L;

        if (effectiveFormat == LeagueMatchFormat.ONE_VS_ONE) {
            for (int a = 0; a < n - 1; a++) {
                PlayerContext p1 = activeCtx[a];
                for (int b = a + 1; b < n; b++) {
                    PlayerContext p2 = activeCtx[b];

                    benchIds.clear();
                    for (int k = 0; k < n; k++) {
                        if (k != a && k != b) {
                            benchIds.add(activeIds.get(k));
                        }
                    }

                    evaluateIntoTop(p1, null, p2, null, benchIds, contextMap, effectiveMode, reasonsBuffer, topMatches, order++);
                }
            }
        } else {
            for (int a = 0; a < n - 3; a++) {
                PlayerContext p1 = activeCtx[a];
                for (int b = a + 1; b < n - 2; b++) {
                    PlayerContext p2 = activeCtx[b];
                    for (int c = b + 1; c < n - 1; c++) {
                        PlayerContext p3 = activeCtx[c];
                        for (int d = c + 1; d < n; d++) {
                            PlayerContext p4 = activeCtx[d];

                            benchIds.clear();
                            for (int k = 0; k < n; k++) {
                                if (k != a && k != b && k != c && k != d) {
                                    benchIds.add(activeIds.get(k));
                                }
                            }

                            evaluateIntoTop(p1, p2, p3, p4, benchIds, contextMap, effectiveMode, reasonsBuffer, topMatches, order++);
                            evaluateIntoTop(p1, p3, p2, p4, benchIds, contextMap, effectiveMode, reasonsBuffer, topMatches, order++);
                            evaluateIntoTop(p1, p4, p2, p3, benchIds, contextMap, effectiveMode, reasonsBuffer, topMatches, order++);
                        }
                    }
                }
            }
        }

        List<EvaluatedMatch> sortedTop = new ArrayList<>(topMatches);
        sortedTop.sort(Comparator.comparingDouble(EvaluatedMatch::getPenaltyScore)
                .thenComparingLong(EvaluatedMatch::getOrder));

        return sortedTop.stream().map(this::mapToDto).toList();
    }

    private String resolveMode(String modeOverride, Season season) {
        if (modeOverride != null && !modeOverride.isBlank()) {
            String upper = modeOverride.trim().toUpperCase(Locale.ROOT);
            if (Season.MATCHMAKING_SEASON_RESET.equals(upper)
                    || Season.MATCHMAKING_ROTATION_ONLY.equals(upper)
                    || Season.MATCHMAKING_BALANCED_ELO.equals(upper)
                    || Season.MATCHMAKING_FAIR_MIX.equals(upper)) {
                return upper;
            }
        }
        return season != null ? season.getEffectiveMatchmakingMode() : Season.MATCHMAKING_FAIR_MIX;
    }

    private void evaluateIntoTop(
            PlayerContext t1p1, PlayerContext t1p2, PlayerContext t2p1, PlayerContext t2p2,
            List<String> benchIds, Map<String, PlayerContext> contextMap, String effectiveMode,
            List<String> reasonsBuffer, PriorityQueue<EvaluatedMatch> topMatches, long order
    ) {
        MatchContext context = new MatchContext(
                t1p1, t1p2, t2p1, t2p2,
                benchIds, contextMap, effectiveMode
        );

        double totalPenalty = 0.0;
        reasonsBuffer.clear();

        for (int i = 0; i < scoringRules.size(); i++) {
            RuleResult result = scoringRules.get(i).evaluate(context, matchmakingProperties);
            if (result.penalty() != 0 || result.reason() != null) {
                totalPenalty += result.penalty();
                if (result.reason() != null && !result.reason().isBlank()) {
                    reasonsBuffer.add(result.reason());
                }
            }
        }

        if (topMatches.size() >= MAX_SUGGESTIONS && totalPenalty >= topMatches.peek().getPenaltyScore()) {
            return;
        }

        String primaryReason = reasonsBuffer.isEmpty() ? "Święty Graal (Brak Kar)" : String.join(", ", reasonsBuffer);
        List<PlayerContext> homePlayers = t1p2 != null ? List.of(t1p1, t1p2) : List.of(t1p1);
        List<PlayerContext> awayPlayers = t2p2 != null ? List.of(t2p1, t2p2) : List.of(t2p1);
        topMatches.offer(new EvaluatedMatch(homePlayers, awayPlayers, totalPenalty, primaryReason, order));
        if (topMatches.size() > MAX_SUGGESTIONS) {
            topMatches.poll();
        }
    }

    private MatchmakingDto.Suggestion mapToDto(EvaluatedMatch em) {
        List<MatchmakingDto.PlayerInfo> home = em.home.stream().map(p -> new MatchmakingDto.PlayerInfo(p.getId(), p.getAlias(), p.getElo(), p.getTotalPlayed())).toList();
        List<MatchmakingDto.PlayerInfo> away = em.away.stream().map(p -> new MatchmakingDto.PlayerInfo(p.getId(), p.getAlias(), p.getElo(), p.getTotalPlayed())).toList();
        return new MatchmakingDto.Suggestion(home, away, em.penaltyScore, em.reason);
    }

    private Map<String, PlayerContext> buildPlayerContexts(
            List<String> presentIds,
            List<Match> matchesToday,
            List<Match> seasonMatches,
            String leagueId,
            int currentMatchweek,
            String effectiveMode,
            LeagueMatchFormat effectiveFormat
    ) {
        Map<String, PlayerContext> map = new HashMap<>();
        List<Player> players = playerRepository.findAllById(presentIds);
        Map<String, String> leagueNames = leagueId != null
                ? leaguePlayerAliasRepository.findByLeagueId(leagueId).stream()
                        .collect(java.util.stream.Collectors.toMap(
                                a -> a.getPlayerId(), a -> a.getLeagueAlias(), (x, y) -> x))
                : Map.of();

        List<Match> formatMatchesToday = matchesToday.stream()
                .filter(m -> matchesFormat(m, effectiveFormat))
                .toList();

        List<Match> seasonFinishedMatches = seasonMatches.stream()
                .filter(Match::isFinished)
                .filter(m -> matchesFormat(m, effectiveFormat))
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        BigDecimal baseDefault = ratingProperties.getDefaultStartRating();
        int decayDays = matchmakingProperties.getWeights().getElo().getDecayAfterDays();
        int formStep = matchmakingProperties.getWeights().getElo().getFormStep();
        LocalDateTime decayCutoff = LocalDateTime.now().minusDays(Math.max(1, decayDays));

        boolean needsLeagueEloAndForm = leagueId != null
                && !Season.MATCHMAKING_ROTATION_ONLY.equals(effectiveMode)
                && !Season.MATCHMAKING_SEASON_RESET.equals(effectiveMode);

        Map<String, LatestRatingSnapshot> latestRatings = needsLeagueEloAndForm
                ? fetchLatestRatingsByFormat(leagueId, presentIds, effectiveFormat)
                : Map.of();
        List<Match> leagueRecentFinishedMatches = needsLeagueEloAndForm
                ? fetchRecentLeagueFinishedMatchesForPlayers(leagueId, presentIds, decayCutoff).stream()
                        .filter(m -> matchesFormat(m, effectiveFormat))
                        .toList()
                : List.of();

        for (Player p : players) {
            BigDecimal effectiveElo = resolveEffectiveElo(
                    p.getId(), effectiveMode, baseDefault,
                    decayCutoff, formStep, currentMatchweek, seasonFinishedMatches, leagueRecentFinishedMatches, latestRatings
            );
            map.put(p.getId(), new PlayerContext(p.getId(), leagueNames.getOrDefault(p.getId(), p.getAlias()), effectiveElo));
        }

        // Dzisiejsze mecze budują rotację na ławce, ciągi grania oraz twardą pamięć par/rywali
        for (Match match : formatMatchesToday) {
            Set<String> homeIds = extractIds(match.getHomeSide());
            Set<String> awayIds = extractIds(match.getAwaySide());
            Set<String> playedInMatch = new HashSet<>(homeIds);
            playedInMatch.addAll(awayIds);

            for (String id : presentIds) {
                PlayerContext ctx = map.get(id);
                if (ctx == null) continue;
                if (playedInMatch.contains(id)) {
                    ctx.setTotalPlayed(ctx.getTotalPlayed() + 1);
                    ctx.setConsecutivePlayed(ctx.getConsecutivePlayed() + 1);
                    ctx.setConsecutiveBenched(0);
                } else {
                    ctx.setConsecutiveBenched(ctx.getConsecutiveBenched() + 1);
                    ctx.setConsecutivePlayed(0);
                }
            }
            updateHistoryMap(homeIds, homeIds, map, true, false);
            updateHistoryMap(awayIds, awayIds, map, true, false);
            updateHistoryMap(homeIds, awayIds, map, false, false);
            updateHistoryMap(awayIds, homeIds, map, false, false);
        }

        // Poprzednie kolejki bieżącego sezonu dostarczają łagodnej pamięci powtarzalności par/rywali
        for (Match match : seasonFinishedMatches) {
            if (match.getMatchweek() == currentMatchweek) {
                continue;
            }
            Set<String> homeIds = extractIds(match.getHomeSide());
            Set<String> awayIds = extractIds(match.getAwaySide());
            updateHistoryMap(homeIds, homeIds, map, true, true);
            updateHistoryMap(awayIds, awayIds, map, true, true);
            updateHistoryMap(homeIds, awayIds, map, false, true);
            updateHistoryMap(awayIds, homeIds, map, false, true);
        }

        return map;
    }

    private Map<String, LatestRatingSnapshot> fetchLatestRatingsByFormat(
            String leagueId,
            List<String> playerIds,
            LeagueMatchFormat format
    ) {
        if (playerIds == null || playerIds.isEmpty()) {
            return Map.of();
        }
        Criteria formatCriteria = format == LeagueMatchFormat.ONE_VS_ONE
                ? Criteria.where("matchFormat").is(LeagueMatchFormat.ONE_VS_ONE.name())
                : new Criteria().orOperator(
                        Criteria.where("matchFormat").is(LeagueMatchFormat.TWO_VS_TWO.name()),
                        Criteria.where("matchFormat").is(null)
                );
        Aggregation agg = Aggregation.newAggregation(
                Aggregation.match(Criteria.where("leagueId").is(leagueId)
                        .and("playerId").in(playerIds)
                        .andOperator(formatCriteria)),
                // w fetchLatestRatingsByFormat:
                Aggregation.sort(Sort.Direction.DESC, "lastMatchAt"),
                Aggregation.group("playerId")
                        .first("ratingAfter").as("ratingAfter")
                        .first("lastMatchAt").as("lastMatchAt")

        );
        List<LatestRatingSnapshot> results = mongoTemplate.aggregate(agg, PlayerRatingHistory.class, LatestRatingSnapshot.class)
                .getMappedResults();
        Map<String, LatestRatingSnapshot> map = new HashMap<>(results.size() * 2);
        for (LatestRatingSnapshot snap : results) {
            if (snap.id() != null) {
                map.put(snap.id(), snap);
            }
        }
        return map;
    }

    private List<Match> fetchRecentLeagueFinishedMatchesForPlayers(
            String leagueId,
            List<String> playerIds,
            LocalDateTime decayCutoff
    ) {
        if (playerIds == null || playerIds.isEmpty()) {
            return List.of();
        }
        Query query = new Query(Criteria.where("leagueId").is(leagueId)
                .and("finished").is(true)
                .and("createdAt").gte(decayCutoff)
                .orOperator(
                        Criteria.where("homeSide.players.playerId").in(playerIds),
                        Criteria.where("awaySide.players.playerId").in(playerIds)
                ))
                .with(Sort.by(Sort.Direction.DESC, "createdAt"));
        query.fields()
                .include("_id")
                .include("createdAt")
                .include("matchweek")
                .include("homeSide.goals")
                .include("homeSide.players.playerId")
                .include("awaySide.goals")
                .include("awaySide.players.playerId");
        return mongoTemplate.find(query, Match.class);
    }

    private BigDecimal resolveEffectiveElo(
            String playerId,
            String mode,
            BigDecimal baseDefault,
            LocalDateTime decayCutoff,
            int formStep,
            int currentMatchweek,
            List<Match> seasonFinishedMatches,
            List<Match> leagueRecentFinishedMatches,
            Map<String, LatestRatingSnapshot> latestRatings
    ) {
        if (Season.MATCHMAKING_ROTATION_ONLY.equals(mode)) {
            return baseDefault;
        }

        if (Season.MATCHMAKING_SEASON_RESET.equals(mode)) {
            double seasonalScore = baseDefault.doubleValue();
            List<Match> playerSeasonMatches = new ArrayList<>();
            for (Match m : seasonFinishedMatches) {
                if (containsPlayer(m.getHomeSide(), playerId) || containsPlayer(m.getAwaySide(), playerId)) {
                    playerSeasonMatches.add(m);
                }
            }
            for (Match m : playerSeasonMatches) {
                seasonalScore += matchOutcomeSign(m, playerId) * 15.0;
            }
            double formDelta = computeRecentFormDelta(playerId, playerSeasonMatches, List.of(), decayCutoff, formStep, currentMatchweek);
            return BigDecimal.valueOf(seasonalScore + formDelta).setScale(1, RoundingMode.HALF_UP);
        }

        double baseElo = baseDefault.doubleValue();
        LocalDateTime lastEloDate = null;
        LatestRatingSnapshot latest = latestRatings.get(playerId);
        if (latest != null && latest.ratingAfter() != null) {
            baseElo = latest.ratingAfter().doubleValue();
            lastEloDate = latest.lastMatchAt();
        }


        // Jeśli gracz nie grał od > 400 dni, wygaszamy połowę odchylenia od 1000, by stare ELO nie zamrażało składów
        if (lastEloDate != null && lastEloDate.isBefore(decayCutoff)) {
            double defaultVal = baseDefault.doubleValue();
            baseElo = defaultVal + (baseElo - defaultVal) * 0.5;
        }

        double formDelta = computeRecentFormDelta(playerId, seasonFinishedMatches, leagueRecentFinishedMatches, decayCutoff, formStep, currentMatchweek);
        return BigDecimal.valueOf(baseElo + formDelta).setScale(1, RoundingMode.HALF_UP);
    }

    private double computeRecentFormDelta(
            String playerId,
            List<Match> seasonMatchesDesc,
            List<Match> leagueMatchesDesc,
            LocalDateTime decayCutoff,
            int formStep,
            int currentMatchweek
    ) {
        final double[] recencyWeights = {1.4, 1.2, 1.0, 0.8, 0.6};
        final double todayMultiplier = 1.5;

        record FormEntry(int outcome, boolean isToday) {}
        List<FormEntry> entries = new ArrayList<>(5);
        Set<String> seenIds = new HashSet<>();

        for (Match m : seasonMatchesDesc) {
            if (entries.size() >= 5) break;
            if (containsPlayer(m.getHomeSide(), playerId) || containsPlayer(m.getAwaySide(), playerId)) {
                entries.add(new FormEntry(matchOutcomeSign(m, playerId), m.getMatchweek() == currentMatchweek));
                if (m.getId() != null) seenIds.add(m.getId());
            }
        }

        for (Match m : leagueMatchesDesc) {
            if (entries.size() >= 5) break;
            if (m.getId() != null && seenIds.contains(m.getId())) continue;
            if (m.getCreatedAt() != null && m.getCreatedAt().isBefore(decayCutoff)) break;
            if (containsPlayer(m.getHomeSide(), playerId) || containsPlayer(m.getAwaySide(), playerId)) {
                entries.add(new FormEntry(matchOutcomeSign(m, playerId), false));
            }
        }

        double weightedSum = 0.0;
        for (int i = 0; i < entries.size(); i++) {
            FormEntry entry = entries.get(i);
            double weight = recencyWeights[i] * (entry.isToday() ? todayMultiplier : 1.0);
            weightedSum += entry.outcome() * weight;
        }

        double maxDelta = 5.0 * formStep;
        return Math.max(-maxDelta, Math.min(maxDelta, weightedSum * formStep));
    }

    private int matchOutcomeSign(Match m, String playerId) {
        if (m.getHomeSide() == null || m.getAwaySide() == null) return 0;
        boolean inHome = containsPlayer(m.getHomeSide(), playerId);
        int myGoals = inHome ? m.getHomeSide().getGoals() : m.getAwaySide().getGoals();
        int oppGoals = inHome ? m.getAwaySide().getGoals() : m.getHomeSide().getGoals();
        return Integer.compare(myGoals, oppGoals);
    }

    private boolean containsPlayer(Match.MatchSide side, String playerId) {
        if (side == null || side.getPlayers() == null || playerId == null) {
            return false;
        }
        List<Match.PlayerStats> players = side.getPlayers();
        for (int i = 0; i < players.size(); i++) {
            if (playerId.equals(players.get(i).getPlayerId())) {
                return true;
            }
        }
        return false;
    }

    private void updateHistoryMap(Set<String> groupA, Set<String> groupB, Map<String, PlayerContext> map, boolean isTeammate, boolean seasonLevel) {
        for (String idA : groupA) {
            PlayerContext ctxA = map.get(idA);
            if (ctxA == null) continue;
            for (String idB : groupB) {
                if (idA.equals(idB)) continue;
                if (isTeammate) {
                    (seasonLevel ? ctxA.getSeasonPlayedWith() : ctxA.getPlayedWith()).merge(idB, 1, Integer::sum);
                } else {
                    (seasonLevel ? ctxA.getSeasonPlayedAgainst() : ctxA.getPlayedAgainst()).merge(idB, 1, Integer::sum);
                }
            }
        }
    }

    private boolean matchesFormat(Match m, LeagueMatchFormat format) {
        if (m == null) {
            return false;
        }
        int expectedSideSize = format == LeagueMatchFormat.ONE_VS_ONE ? 1 : 2;
        int homeSize = m.getHomeSide() != null && m.getHomeSide().getPlayers() != null
                ? m.getHomeSide().getPlayers().size()
                : 0;
        int awaySize = m.getAwaySide() != null && m.getAwaySide().getPlayers() != null
                ? m.getAwaySide().getPlayers().size()
                : 0;
        return homeSize == expectedSideSize && awaySize == expectedSideSize;
    }

    private Set<String> extractIds(Match.MatchSide side) {
        if (side == null || side.getPlayers() == null) return Collections.emptySet();
        return side.getPlayers().stream().map(Match.PlayerStats::getPlayerId).collect(Collectors.toSet());
    }

    // rekord na dole klasy:
    private record LatestRatingSnapshot(String id, BigDecimal ratingAfter, LocalDateTime lastMatchAt) {}


    @Data
    private static class EvaluatedMatch {
        final List<PlayerContext> home;
        final List<PlayerContext> away;
        final double penaltyScore;
        final String reason;
        final long order;
    }
}