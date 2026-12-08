package pl.backend.spodek.rating.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.League;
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
        return historyRepository.findFirstByLeagueIdAndPlayerIdOrderByCreatedAtDesc(leagueId, playerId)
                .map(PlayerRatingHistory::getRatingAfter)
                .orElse(ratingProperties.getDefaultStartRating());
    }

    public void applyMatchRating(Match match) {
        if (match == null
                || !isPlayerEloEnabled(match.getLeagueId())
                || isCupEloDisabled(match.getSeasonId(), null)
                || hasMissingPlayers(match)) {
            return;
        }
        applyMatchRating(match, new HashMap<>(), null);
    }

    private void applyMatchRating(Match match, Map<String, BigDecimal> ratingCache, Map<String, Boolean> cupEloDisabledCache) {
        if (match == null || isCupEloDisabled(match.getSeasonId(), cupEloDisabledCache) || hasMissingPlayers(match)) {
            log.debug("Pomijam przeliczenie ELO dla meczu {} (wyłączone ELO w pucharze lub brak pełnych składów).",
                    match != null ? match.getId() : null);
            return;
        }
        RatingRequest request = buildRatingRequest(match, ratingCache);
        RatingResponse response = ratingService.calculateRating(request);
        saveHistoryRecords(match, response);
        response.getPlayers().forEach(p -> ratingCache.put(p.getId(), p.getRating()));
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
        Map<String, Boolean> cupEloDisabledCache = new HashMap<>();
        for (Match match : matchesToRecalculate) {
            applyMatchRating(match, ratingCache, cupEloDisabledCache);
        }
    }

    private RatingRequest buildRatingRequest(Match match, Map<String, BigDecimal> ratingCache) {
        return RatingRequest.builder()
                .teamA(mapToTeamData(match.getHomeSide(), match.getLeagueId(), ratingCache))
                .teamB(mapToTeamData(match.getAwaySide(), match.getLeagueId(), ratingCache))
                .mode(RatingMode.TEAM.name())
                .matchWeightIndex(ratingProperties.getMatchWeightIndexDefault())
                .penaltyWinnerSide(match.getPenaltyWinnerSide())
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
        if (match == null
                || !isPlayerEloEnabled(match.getLeagueId())
                || isCupEloDisabled(match.getSeasonId(), null)
                || hasMissingPlayers(match)) {
            return;
        }
        RatingRequest request = buildRatingRequest(match, new HashMap<>());
        RatingResponse response = ratingService.calculateRating(request);

        updateSideWithLiveRatings(match.getHomeSide(), response);
        updateSideWithLiveRatings(match.getAwaySide(), response);
    }

    private boolean isCupEloDisabled(String seasonId, Map<String, Boolean> cache) {
        if (seasonId == null || seasonId.isBlank() || seasonRepository == null) {
            return false;
        }
        if (cache != null && cache.containsKey(seasonId)) {
            return cache.get(seasonId);
        }
        boolean disabled = seasonRepository.findById(seasonId)
                .map(s -> s.isCup() && s.getCupConfig() != null
                        && (!s.getCupConfig().isEloEnabled()
                            || pl.backend.spodek.model.Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(s.getCupConfig().getBracketMode())))
                .orElse(false);
        if (cache != null) {
            cache.put(seasonId, disabled);
        }
        return disabled;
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
