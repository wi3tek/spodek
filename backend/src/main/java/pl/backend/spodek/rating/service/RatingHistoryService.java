package pl.backend.spodek.rating.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.rating.model.enums.RatingMode;
import pl.backend.spodek.rating.model.request.GamePlayerData;
import pl.backend.spodek.rating.model.request.GameTeamData;
import pl.backend.spodek.rating.model.request.RatingRequest;
import pl.backend.spodek.rating.model.response.RatingResponse;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;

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
    private final RatingService ratingService;
    private final RatingProperties ratingProperties;

    public BigDecimal getLatestRatingForPlayer(String leagueId, String playerId) {
        return historyRepository.findFirstByLeagueIdAndPlayerIdOrderByCreatedAtDesc(leagueId, playerId)
                .map(PlayerRatingHistory::getRatingAfter)
                .orElse(ratingProperties.getDefaultStartRating());
    }

    public void applyMatchRating(Match match) {
        applyMatchRating(match, new HashMap<>());
    }

    private void applyMatchRating(Match match, Map<String, BigDecimal> ratingCache) {
        RatingRequest request = buildRatingRequest(match, ratingCache);
        RatingResponse response = ratingService.calculateRating(request);
        saveHistoryRecords(match, response);
        response.getPlayers().forEach(p -> ratingCache.put(p.getId(), p.getRating()));
    }

    public void recalculateHistoryFromMatch(String leagueId, LocalDateTime changeTime) {
        log.info("🔄 Uruchamiam przeliczanie wsteczne rankingu dla ligi {} od czasu: {}", leagueId, changeTime);

        historyRepository.deleteByLeagueIdAndCreatedAtGreaterThanEqual(leagueId, changeTime);

        List<Match> matchesToRecalculate = matchRepository
                .findByLeagueIdAndFinishedAndCreatedAtGreaterThanEqualOrderByCreatedAtAsc(leagueId, true, changeTime);

        Map<String, BigDecimal> ratingCache = new HashMap<>();
        for (Match match : matchesToRecalculate) {
            applyMatchRating(match, ratingCache);
        }
    }

    private RatingRequest buildRatingRequest(Match match, Map<String, BigDecimal> ratingCache) {
        return RatingRequest.builder()
                .teamA(mapToTeamData(match.getHomeSide(), match.getLeagueId(), ratingCache))
                .teamB(mapToTeamData(match.getAwaySide(), match.getLeagueId(), ratingCache))
                .mode(RatingMode.TEAM.name())
                .matchWeightIndex(ratingProperties.getMatchWeightIndexDefault())
                .build();
    }

    private GameTeamData mapToTeamData(Match.MatchSide side, String leagueId, Map<String, BigDecimal> ratingCache) {
        List<GamePlayerData> playersData = side.getPlayers().stream()
                .map(playerStats -> {
                    String playerId = playerStats.getPlayerId();
                    BigDecimal currentRating = ratingCache.computeIfAbsent(
                            playerId,
                            id -> getLatestRatingForPlayer(leagueId, id)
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

    private void saveHistoryRecords(Match match, RatingResponse response) {
        List<PlayerRatingHistory> historyRecords = response.getPlayers().stream()
                .map(playerData -> PlayerRatingHistory.builder()
                        .playerId(playerData.getId())
                        .matchId(match.getId())
                        .leagueId(match.getLeagueId())
                        .ratingBefore(playerData.getRating().subtract(playerData.getRatingDifference()))
                        .ratingAfter(playerData.getRating())
                        .ratingDifference(playerData.getRatingDifference())
                        .build())
                .toList();

        historyRepository.saveAll(historyRecords);
    }

    public void enrichMatchWithLiveRating(Match match) {
        RatingRequest request = buildRatingRequest(match, new HashMap<>());
        RatingResponse response = ratingService.calculateRating(request);

        updateSideWithLiveRatings(match.getHomeSide(), response);
        updateSideWithLiveRatings(match.getAwaySide(), response);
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
