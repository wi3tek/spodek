package pl.backend.spodek.rating.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeagueMatchFormat;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.SportType;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.rating.model.enums.RatingMode;
import pl.backend.spodek.rating.model.request.GamePlayerData;
import pl.backend.spodek.rating.model.request.GameTeamData;
import pl.backend.spodek.rating.model.request.RatingRequest;
import pl.backend.spodek.rating.model.response.RatingResponse;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.SeasonRepository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class RatingHistoryService {

    private final PlayerRatingHistoryRepository historyRepository;
    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final RatingService ratingService;
    private final RatingProperties ratingProperties;

    public BigDecimal getLatestRatingForPlayer(String leagueId, String playerId) {
        return getLatestRatingForPlayer(leagueId, LeagueMatchFormat.DEFAULT.name(), playerId);
    }

    public BigDecimal getLatestRatingForPlayer(String leagueId, String matchFormat, String playerId) {
        String effectiveFormat = LeagueMatchFormat.fromString(matchFormat).name();
        return historyRepository
                .findFirstByLeagueIdAndMatchFormatAndPlayerIdOrderByCreatedAtDesc(leagueId, effectiveFormat, playerId)
                .map(PlayerRatingHistory::getRatingAfter)
                .orElse(ratingProperties.getDefaultStartRating());
    }

    public void applyMatchRating(Match match) {
        if (match == null
                || !isPlayerEloEnabled(match.getLeagueId())
                || hasMissingPlayers(match)) {
            return;
        }
        applyMatchRating(match, new HashMap<>(), new HashMap<>());
    }

    private void applyMatchRating(
            Match match,
            Map<String, BigDecimal> ratingCache,
            Map<String, String> seasonFormatCache
    ) {
        if (match == null || hasMissingPlayers(match)) {
            log.debug("Pomijam przeliczenie ELO dla meczu {} (brak pełnych składów).",
                    match != null ? match.getId() : null);
            return;
        }
        String matchFormat = resolveMatchFormat(match, seasonFormatCache);
        RatingRequest request = buildRatingRequest(match, matchFormat, ratingCache);
        RatingResponse response = ratingService.calculateRating(request);
        saveHistoryRecords(match, matchFormat, response);
        response.getPlayers().forEach(p -> ratingCache.put(matchFormat + ":" + p.getId(), p.getRating()));
    }

    public void recalculateFullLeagueHistory(String leagueId) {
        log.info("🔄 Uruchamiam pełne przeliczenie ELO per format dla ligi {}", leagueId);
        historyRepository.deleteByLeagueId(leagueId);

        if (!isPlayerEloEnabled(leagueId)) {
            log.debug("Indywidualne ELO wyłączone dla dyscypliny ligi {} — pomijam przeliczanie.", leagueId);
            return;
        }

        List<Match> allFinished = matchRepository
                .findByLeagueIdAndFinishedAndCreatedAtGreaterThanEqualOrderByCreatedAtAsc(
                        leagueId, true, LocalDateTime.of(1970, 1, 1, 0, 0));

        Map<String, BigDecimal> ratingCache = new HashMap<>();
        Map<String, String> seasonFormatCache = new HashMap<>();
        for (Match match : allFinished) {
            applyMatchRating(match, ratingCache, seasonFormatCache);
        }
    }

    public void recalculateHistoryFromMatch(String leagueId, LocalDateTime changeTime) {
        log.info("🔄 Uruchamiam przeliczanie wsteczne rankingu dla ligi {} od czasu: {}", leagueId, changeTime);

        historyRepository.deleteByLeagueIdAndCreatedAtGreaterThanEqual(leagueId, changeTime);

        if (!isPlayerEloEnabled(leagueId)) {
            log.debug("Indywidualne ELO wyłączone dla dyscypliny ligi {} — pomijam przeliczanie.", leagueId);
            return;
        }

        List<Match> matchesToRecalculate = matchRepository
                .findByLeagueIdAndFinishedAndCreatedAtGreaterThanEqualOrderByCreatedAtAsc(leagueId, true, changeTime);

        Map<String, BigDecimal> ratingCache = new HashMap<>();
        Map<String, String> seasonFormatCache = new HashMap<>();
        for (Match match : matchesToRecalculate) {
            applyMatchRating(match, ratingCache, seasonFormatCache);
        }
    }

    private RatingRequest buildRatingRequest(Match match, String matchFormat, Map<String, BigDecimal> ratingCache) {
        return RatingRequest.builder()
                .teamA(mapToTeamData(match.getHomeSide(), match.getLeagueId(), matchFormat, ratingCache))
                .teamB(mapToTeamData(match.getAwaySide(), match.getLeagueId(), matchFormat, ratingCache))
                .mode(RatingMode.TEAM.name())
                .matchWeightIndex(ratingProperties.getMatchWeightIndexDefault())
                .penaltyWinnerSide(match.getPenaltyWinnerSide())
                .build();
    }

    private GameTeamData mapToTeamData(
            Match.MatchSide side,
            String leagueId,
            String matchFormat,
            Map<String, BigDecimal> ratingCache
    ) {
        List<GamePlayerData> playersData = side.getPlayers().stream()
                .map(playerStats -> {
                    String playerId = playerStats.getPlayerId();
                    String cacheKey = matchFormat + ":" + playerId;
                    BigDecimal currentRating = ratingCache.computeIfAbsent(
                            cacheKey,
                            k -> getLatestRatingForPlayer(leagueId, matchFormat, playerId)
                    );
                    return GamePlayerData.builder()
                            .id(playerId)
                            .rating(currentRating)
                            .build();
                })
                .toList();

        return GameTeamData.builder()
                .goals(side.getGoals())
                .players(playersData)
                .build();
    }

    private void saveHistoryRecords(Match match, String matchFormat, RatingResponse response) {
        List<PlayerRatingHistory> historyRecords = response.getPlayers().stream()
                .map(playerData -> PlayerRatingHistory.builder()
                        .playerId(playerData.getId())
                        .matchId(match.getId())
                        .leagueId(match.getLeagueId())
                        .matchFormat(matchFormat)
                        .ratingBefore(playerData.getRating().subtract(playerData.getRatingDifference()))
                        .ratingAfter(playerData.getRating())
                        .ratingDifference(playerData.getRatingDifference())
                        .build())
                .toList();

        historyRepository.saveAll(historyRecords);
    }

    public void enrichMatchWithLiveRating(Match match) {
        if (match == null
                || !isPlayerEloEnabled(match.getLeagueId())
                || hasMissingPlayers(match)) {
            return;
        }
        String matchFormat = resolveMatchFormat(match, new HashMap<>());
        RatingRequest request = buildRatingRequest(match, matchFormat, new HashMap<>());
        RatingResponse response = ratingService.calculateRating(request);

        updateSideWithLiveRatings(match.getHomeSide(), response);
        updateSideWithLiveRatings(match.getAwaySide(), response);
    }

    private String resolveMatchFormat(Match match, Map<String, String> seasonFormatCache) {
        String seasonId = match.getSeasonId();
        if (seasonId != null && !seasonId.isBlank() && seasonRepository != null) {
            if (seasonFormatCache.containsKey(seasonId)) {
                return seasonFormatCache.get(seasonId);
            }
            String resolved = seasonRepository.findById(seasonId)
                    .map(s -> s.getEffectiveMatchFormat().name())
                    .orElse(null);
            if (resolved != null) {
                seasonFormatCache.put(seasonId, resolved);
                return resolved;
            }
        }
        int homeCount = (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null)
                ? match.getHomeSide().getPlayers().size() : 0;
        int awayCount = (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null)
                ? match.getAwaySide().getPlayers().size() : 0;
        return (homeCount == 1 && awayCount == 1)
                ? LeagueMatchFormat.ONE_VS_ONE.name()
                : LeagueMatchFormat.TWO_VS_TWO.name();
    }

    private boolean isPlayerEloEnabled(String leagueId) {
        if (leagueId == null || leagueId.isBlank()) {
            return SportType.DEFAULT.isPlayerEloEnabled();
        }
        return leagueRepository.findById(leagueId)
                .map(League::getEffectiveSportType)
                .map(SportType::isPlayerEloEnabled)
                .orElse(SportType.DEFAULT.isPlayerEloEnabled());
    }

    private boolean hasMissingPlayers(Match match) {
        return match.getHomeSide() == null
                || match.getAwaySide() == null
                || match.getHomeSide().getPlayers() == null
                || match.getAwaySide().getPlayers() == null
                || match.getHomeSide().getPlayers().isEmpty()
                || match.getAwaySide().getPlayers().isEmpty();
    }

    private void updateSideWithLiveRatings(Match.MatchSide side, RatingResponse response) {
        if (side == null || side.getPlayers() == null) return;

        side.getPlayers().forEach(playerStats ->
                response.getPlayers().stream()
                        .filter(p -> p.getId().equals(playerStats.getPlayerId()))
                        .findFirst()
                        .ifPresent(ratingData -> {
                            playerStats.setLiveRating(ratingData.getRating());
                            playerStats.setLiveRatingDifference(ratingData.getRatingDifference());
                        }));
    }
}