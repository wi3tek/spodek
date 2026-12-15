package pl.backend.spodek.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class GlobalLeagueTableDto {

    private GlobalLeagueTableDto() {}

    public record GlobalTableEntry(
            String playerId,
            String alias,
            String imageUrl,
            boolean verifiedAccount,
            boolean guest,
            String managedByAlias,
            int matchesPlayed,
            int wins,
            int draws,
            int losses,
            int individualGoals,
            int assists,
            int ownGoals,
            int goalsScored,
            int goalsLost,
            int goalDifference,
            int yellowCards,
            int redCards,
            int points,
            BigDecimal winRatio,
            BigDecimal currentElo,
            BigDecimal eloDifference,
            int matchesInFormat,
            boolean eloProvisional,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats
    ) {}

    public record GlobalLeagueTableResponse(
            List<String> availableCompetitionTypes,
            Map<String, List<String>> formatsByCompetitionType,
            Set<String> livePlayerIds,
            boolean playerEloEnabled,
            Map<String, List<GlobalTableEntry>> tables
    ) {}
}