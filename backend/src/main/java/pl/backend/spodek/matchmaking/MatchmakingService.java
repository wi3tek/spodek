package pl.backend.spodek.matchmaking;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.MatchmakingDto;
import pl.backend.spodek.matchmaking.model.MatchContext;
import pl.backend.spodek.matchmaking.model.PlayerContext;
import pl.backend.spodek.matchmaking.model.RuleResult;
import pl.backend.spodek.matchmaking.rules.MatchScoringRule;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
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

    private final MatchRepository matchRepository;
    private final PlayerRepository playerRepository;
    private final pl.backend.spodek.repository.LeaguePlayerAliasRepository leaguePlayerAliasRepository;
    private final MatchweekRepository matchweekRepository;
    private final PlayerRatingHistoryRepository ratingRepository;
    private final SeasonRepository seasonRepository;

    // WSTRZYKNIĘTE KONFIGURACJE I REGUŁY
    private final MatchmakingProperties matchmakingProperties;
    private final RatingProperties ratingProperties;
    private final List<MatchScoringRule> scoringRules;

    public List<MatchmakingDto.Suggestion> generateSuggestions(MatchmakingDto.Request request) {
        log.info("Rozpoczynam przygotowanie sugerowanych meczów. Sezon: {}, Kolejka: {}", request.seasonId(),
                request.matchweek());

        Optional<Matchweek> matchweekOpt = matchweekRepository.findBySeasonIdAndMatchweek(request.seasonId(), request.matchweek());
        if (matchweekOpt.isEmpty() || matchweekOpt.get().getPresentPlayerIds().size() < 4) {
            log.warn("Za mało graczy na kanapie do stworzenia meczu!");
            return Collections.emptyList();
        }

        Season season = seasonRepository.findById(request.seasonId()).orElse(null);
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
        if (availablePresentIds.size() < 4) {
            return Collections.emptyList();
        }

        List<String> distinctIds = availablePresentIds.stream().limit(24).toList();
        if (availablePresentIds.size() > 24) {
            log.warn("Ograniczono pulę graczy do 24 w celu uniknięcia nadmiernej złożoności kombinatorycznej.");
        }

        Map<String, PlayerContext> contextMap = buildPlayerContexts(distinctIds, matchesToday, seasonMatches, leagueId, request.matchweek(), effectiveMode);
        List<String> activeIds = distinctIds.stream().filter(contextMap::containsKey).toList();
        if (activeIds.size() < 4) {
            return Collections.emptyList();
        }

        List<List<String>> foursomes = generateCombinations(activeIds, 4);
        List<EvaluatedMatch> allPossibilities = new ArrayList<>();

        for (List<String> f : foursomes) {
            Set<String> foursomeSet = Set.copyOf(f);
            String p1 = f.get(0), p2 = f.get(1), p3 = f.get(2), p4 = f.get(3);
            List<String> benchIds = activeIds.stream().filter(id -> !foursomeSet.contains(id)).toList();

            allPossibilities.add(evaluateMatch(p1, p2, p3, p4, benchIds, contextMap, effectiveMode));
            allPossibilities.add(evaluateMatch(p1, p3, p2, p4, benchIds, contextMap, effectiveMode));
            allPossibilities.add(evaluateMatch(p1, p4, p2, p3, benchIds, contextMap, effectiveMode));
        }

        allPossibilities.sort(Comparator.comparingDouble(EvaluatedMatch::getPenaltyScore));

        return allPossibilities.stream().limit(15).map(this::mapToDto).toList();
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

    // --- CZYSTY, WZORCOWY EVALUATOR ---
    private EvaluatedMatch evaluateMatch(
            String t1p1, String t1p2, String t2p1, String t2p2,
            List<String> benchIds, Map<String, PlayerContext> contextMap, String effectiveMode
    ) {
        MatchContext context = new MatchContext(
                contextMap.get(t1p1), contextMap.get(t1p2),
                contextMap.get(t2p1), contextMap.get(t2p2),
                benchIds, contextMap, effectiveMode
        );

        double totalPenalty = 0.0;
        List<String> reasons = new ArrayList<>();

        // Magia polimorfizmu - przelatujemy przez wszystkie wstrzyknięte reguły
        for (MatchScoringRule rule : scoringRules) {
            RuleResult result = rule.evaluate(context, matchmakingProperties);
            if (result.penalty() != 0 || result.reason() != null) {
                totalPenalty += result.penalty();
                if (result.reason() != null && !result.reason().isBlank()) {
                    reasons.add(result.reason());
                }
            }
        }

        String primaryReason = reasons.isEmpty() ? "Święty Graal (Brak Kar)" : String.join(", ", reasons);
        return new EvaluatedMatch(List.of(context.home1(), context.home2()), List.of(context.away1(), context.away2()), totalPenalty, primaryReason);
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
            String effectiveMode
    ) {
        Map<String, PlayerContext> map = new HashMap<>();
        List<Player> players = playerRepository.findAllById(presentIds);
        Map<String, String> leagueNames = leagueId != null
                ? leaguePlayerAliasRepository.findByLeagueId(leagueId).stream()
                        .collect(java.util.stream.Collectors.toMap(
                                a -> a.getPlayerId(), a -> a.getLeagueAlias(), (x, y) -> x))
                : Map.of();
        List<Match> leagueFinishedMatches = (leagueId != null)
                ? matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                        .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                        .toList()
                : List.of();
        List<Match> seasonFinishedMatches = seasonMatches.stream()
                .filter(Match::isFinished)
                .sorted(Comparator.comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        BigDecimal baseDefault = ratingProperties.getDefaultStartRating();
        int decayDays = matchmakingProperties.getWeights().getElo().getDecayAfterDays();
        int formStep = matchmakingProperties.getWeights().getElo().getFormStep();
        LocalDateTime decayCutoff = LocalDateTime.now().minusDays(Math.max(1, decayDays));

        for (Player p : players) {
            BigDecimal effectiveElo = resolveEffectiveElo(
                    p.getId(), leagueId, effectiveMode, baseDefault,
                    decayCutoff, formStep, currentMatchweek, seasonFinishedMatches, leagueFinishedMatches
            );
            map.put(p.getId(), new PlayerContext(p.getId(), leagueNames.getOrDefault(p.getId(), p.getAlias()), effectiveElo));
        }

        // Dzisiejsze mecze budują rotację na ławce, ciągi grania oraz twardą pamięć par/rywali
        for (Match match : matchesToday) {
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

    private BigDecimal resolveEffectiveElo(
            String playerId,
            String leagueId,
            String mode,
            BigDecimal baseDefault,
            LocalDateTime decayCutoff,
            int formStep,
            int currentMatchweek,
            List<Match> seasonFinishedMatches,
            List<Match> leagueFinishedMatches
    ) {
        if (Season.MATCHMAKING_ROTATION_ONLY.equals(mode)) {
            return baseDefault;
        }

        if (Season.MATCHMAKING_SEASON_RESET.equals(mode)) {
            double seasonalScore = baseDefault.doubleValue();
            List<Match> playerSeasonMatches = new ArrayList<>();
            for (Match m : seasonFinishedMatches) {
                if (extractIds(m.getHomeSide()).contains(playerId) || extractIds(m.getAwaySide()).contains(playerId)) {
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
        if (leagueId != null) {
            Optional<PlayerRatingHistory> latestOpt = ratingRepository
                    .findFirstByLeagueIdAndMatchFormatAndPlayerIdOrderByCreatedAtDesc(
                            leagueId,
                            pl.backend.spodek.model.LeagueMatchFormat.TWO_VS_TWO.name(),
                            playerId
                    );
            if (latestOpt.isPresent() && latestOpt.get().getRatingAfter() != null) {
                baseElo = latestOpt.get().getRatingAfter().doubleValue();
                lastEloDate = latestOpt.get().getCreatedAt();
            }
        }

        // Jeśli gracz nie grał od > 400 dni, wygaszamy połowę odchylenia od 1000, by stare ELO nie zamrażało składów
        if (lastEloDate != null && lastEloDate.isBefore(decayCutoff)) {
            double defaultVal = baseDefault.doubleValue();
            baseElo = defaultVal + (baseElo - defaultVal) * 0.5;
        }

        double formDelta = computeRecentFormDelta(playerId, seasonFinishedMatches, leagueFinishedMatches, decayCutoff, formStep, currentMatchweek);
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
            if (extractIds(m.getHomeSide()).contains(playerId) || extractIds(m.getAwaySide()).contains(playerId)) {
                entries.add(new FormEntry(matchOutcomeSign(m, playerId), m.getMatchweek() == currentMatchweek));
                if (m.getId() != null) seenIds.add(m.getId());
            }
        }

        for (Match m : leagueMatchesDesc) {
            if (entries.size() >= 5) break;
            if (m.getId() != null && seenIds.contains(m.getId())) continue;
            if (m.getCreatedAt() != null && m.getCreatedAt().isBefore(decayCutoff)) break;
            if (extractIds(m.getHomeSide()).contains(playerId) || extractIds(m.getAwaySide()).contains(playerId)) {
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
        boolean inHome = extractIds(m.getHomeSide()).contains(playerId);
        int myGoals = inHome ? m.getHomeSide().getGoals() : m.getAwaySide().getGoals();
        int oppGoals = inHome ? m.getAwaySide().getGoals() : m.getHomeSide().getGoals();
        return Integer.compare(myGoals, oppGoals);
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

    private Set<String> extractIds(Match.MatchSide side) {
        if (side == null || side.getPlayers() == null) return Collections.emptySet();
        return side.getPlayers().stream().map(Match.PlayerStats::getPlayerId).collect(Collectors.toSet());
    }

    private List<List<String>> generateCombinations(List<String> items, int k) {
        List<List<String>> result = new ArrayList<>();
        combineRecursive(items, k, 0, new ArrayList<>(k), result);
        return result;
    }

    private void combineRecursive(List<String> items, int k, int start, List<String> current, List<List<String>> result) {
        if (current.size() == k) {
            result.add(new ArrayList<>(current));
            return;
        }
        for (int i = start; i <= items.size() - (k - current.size()); i++) {
            current.add(items.get(i));
            combineRecursive(items, k, i + 1, current, result);
            current.remove(current.size() - 1);
        }
    }

    @Data
    private static class EvaluatedMatch {
        final List<PlayerContext> home;
        final List<PlayerContext> away;
        final double penaltyScore;
        final String reason;
    }
}