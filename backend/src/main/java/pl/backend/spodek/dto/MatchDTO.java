package pl.backend.spodek.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record MatchDTO(
        String id,
        String seasonId,
        int matchweek,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        boolean finished,
        SideDTO homeSide,
        SideDTO awaySide,
        List<String> comments,
        String cupStage,
        String cupGroupId,
        String cupFixtureId,
        String cupTieId,
        Integer legNumber,
        Integer penaltyHomeGoals,
        Integer penaltyAwayGoals,
        String penaltyWinnerSide,
        String createdBy,
        Integer leagueMatchNumber
) {
    public record SideDTO(
            String assetId,
            String teamId,
            String teamName,
            String logoUrl,
            TeamShieldDto shield,
            int goals,
            List<PlayerInfoDTO> players
    ) {}

    public record PlayerInfoDTO(
            String playerId,
            String alias,
            String imageUrl,
            int goals,
            int ownGoals,
            int assists,
            int yellowCards,
            int redCards,
            BigDecimal liveRating,
            BigDecimal liveRatingDifference
    ) {}
}
