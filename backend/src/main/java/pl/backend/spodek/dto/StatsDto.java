package pl.backend.spodek.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

public class StatsDto {

    public record CompetitionTableEntry(
            int rank,
            String playerId,
            String alias,
            String imageUrl,
            int matchesPlayed,
            int wins,
            int draws,
            int losses,
            int goalsFor,
            int goalsAgainst,
            int goalDifference,
            int points,
            double winPercentage
    ) {
    }

    public record Response(
            List<PlayerForm> forms,
            List<EloChartLine> eloChart,
            List<PlayerRelations> relations,
            List<FunFact> funFacts,
            Leaderboards leaderboards,
            List<CompetitionTableEntry> table
    ) {
        public Response(
                List<PlayerForm> forms,
                List<EloChartLine> eloChart,
                List<PlayerRelations> relations,
                List<FunFact> funFacts,
                Leaderboards leaderboards
        ) {
            this(forms, eloChart, relations, funFacts, leaderboards, List.of());
        }
    }

    // NOWE REKORDY DLA KLASYFIKACJI
    public record Leaderboards(
            List<LeaderboardEntry> topScorers,
            List<LeaderboardEntry> topAssists,
            List<LeaderboardEntry> yellowCards,
            List<LeaderboardEntry> redCards
    ) {
    }

    public record LeaderboardEntry(String alias, int value) {
    }

    // Reszta pozostaje bez zmian...
    // Zaktualizowany rekord w pliku StatsDto.java
    public record PlayerForm(
            String playerId,
            String alias,
            List<String> lastMatches,
            BigDecimal currentElo,
            BigDecimal maxElo,           // NOWE
            LocalDateTime maxEloDate,    // NOWE
            BigDecimal minElo,           // NOWE
            LocalDateTime minEloDate     // NOWE
    ) {
    }

    public record EloChartLine(String alias, List<EloPoint> history) {
    }

    public record EloPoint(LocalDateTime date, BigDecimal elo) {
    }

    public record Relation(
            String opponentOrPartnerAlias,
            int matches,
            int wins,
            int draws,   // NOWE
            int losses,  // NOWE
            int goalsScoredForTeam,
            int goalsLostForTeam
    ) {
    }

    // Zastąp odpowiednie linijki na samym dole pliku StatsDto.java:
    public record FavoriteTeam(String teamId, String teamName, Integer assetId, String logoUrl, TeamShieldDto shield, int matches, int wins, int goalsScored, int goalsConceded) {}
    public record PlayerRelations(String playerId, String alias, List<Relation> playedWith,
                                  List<Relation> playedAgainst, List<FavoriteTeam> favoriteTeams) {
    }

    public record StreakMetric(int current, int best) {}

    public record PlayerFormatBreakdown(
            int matchesPlayed,
            int wins,
            int draws,
            int losses,
            int teamGoalsScored,
            int teamGoalsConceded,
            int cleanSheets,
            double winRatio,
            double winPercentage,
            Double teamGoalsScoredPerMatch,
            Double teamGoalsConcededPerMatch,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats,
            int goals,
            int assists,
            int ownGoals,
            int yellowCards,
            int redCards,
            int hattricks,
            Double goalsPerMatch,
            Double assistsPerMatch,
            Double goalContribPerMatch,
            Double ownGoalsPerMatch,
            StreakMetric winStreak,
            StreakMetric unbeatenStreak,
            StreakMetric drawStreak,
            StreakMetric lossStreak,
            StreakMetric cleanSheetStreak,
            StreakMetric scoringStreak,
            StreakMetric braceStreak
    ) {}

    public record GlobalProfileStats(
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
            StreakMetric winStreak,
            StreakMetric unbeatenStreak,
            StreakMetric drawStreak,
            StreakMetric lossStreak,
            StreakMetric cleanSheetStreak,
            StreakMetric scoringStreak,
            StreakMetric braceStreak,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats,
            int teamGoalsScored,
            int teamGoalsConceded,
            int cleanSheets,
            Double goalsPerMatch,
            Double assistsPerMatch,
            Double goalContribPerMatch,
            Double ownGoalsPerMatch,
            Double teamGoalsScoredPerMatch,
            Double teamGoalsConcededPerMatch,
            Map<String, PlayerFormatBreakdown> formatStats
    ) {}

    public record PlayerProfileStatsResponse(
            String playerId,
            String leagueId,
            String leagueName,
            String alias,
            String imageUrl,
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
            BigDecimal currentElo,
            LocalDateTime lastMatchAt,
            LocalDateTime lastWinAt,
            LocalDateTime lastDrawAt,
            LocalDateTime lastLossAt,
            LocalDateTime lastGoalAt,
            LocalDateTime lastAssistAt,
            LocalDateTime lastHattrickAt,
            StreakMetric winStreak,
            StreakMetric unbeatenStreak,
            StreakMetric drawStreak,
            StreakMetric lossStreak,
            StreakMetric cleanSheetStreak,
            StreakMetric scoringStreak,
            StreakMetric braceStreak,
            GlobalProfileStats global,
            BigDecimal currentElo2v2,
            BigDecimal currentElo1v1,
            int matchesInFormat2v2,
            int matchesInFormat1v1,
            boolean eloProvisional2v2,
            boolean eloProvisional1v1,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats,
            int teamGoalsScored,
            int teamGoalsConceded,
            int cleanSheets,
            Double goalsPerMatch,
            Double assistsPerMatch,
            Double goalContribPerMatch,
            Double ownGoalsPerMatch,
            Double teamGoalsScoredPerMatch,
            Double teamGoalsConcededPerMatch,
            Map<String, PlayerFormatBreakdown> formatStats
    ) {}

    public record PlayerRecentMatchDto(
            String matchId,
            String leagueId,
            String leagueName,
            String seasonId,
            String seasonName,
            LocalDateTime createdAt,
            String playerTeamName,
            String opponentTeamName,
            int scoredGoals,
            int concededGoals,
            String result,
            int goals,
            int assists,
            int ownGoals,
            int yellowCards,
            int redCards,
            BigDecimal eloAfter,
            BigDecimal eloDelta,
            List<String> teammateAliases,
            List<String> opponentAliases,
            String matchFormat
    ) {}

    public record PlayerSeasonCareerStats(
            String seasonId,
            String seasonName,
            String competitionType,
            String status,
            LocalDateTime startDate,
            LocalDateTime endDate,
            int matchesPlayed,
            int wins,
            int draws,
            int losses,
            int goals,
            int assists,
            int ownGoals,
            int yellowCards,
            int redCards,
            double winRatio,
            double winPercentage,
            BigDecimal endElo,
            Integer rank,
            boolean qualified,
            int minMatchesRequired,
            String matchFormat,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats,
            int teamGoalsScored,
            int teamGoalsConceded,
            int cleanSheets,
            Double goalsPerMatch,
            Double assistsPerMatch,
            Double goalContribPerMatch,
            Double ownGoalsPerMatch,
            Double teamGoalsScoredPerMatch,
            Double teamGoalsConcededPerMatch
    ) {}

    public record PlayerLeagueCareerStats(
            String leagueId,
            String leagueName,
            BigDecimal currentElo,
            int matchesPlayed,
            int wins,
            int draws,
            int losses,
            int goals,
            int assists,
            int ownGoals,
            int yellowCards,
            int redCards,
            double winRatio,
            double winPercentage,
            int seasonTitlesCount,
            int cupTitlesCount,
            List<PlayerSeasonCareerStats> seasons,
            BigDecimal currentElo2v2,
            BigDecimal currentElo1v1,
            int matchesInFormat2v2,
            int matchesInFormat1v1,
            boolean eloProvisional2v2,
            boolean eloProvisional1v1,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats,
            int teamGoalsScored,
            int teamGoalsConceded,
            int cleanSheets,
            Double goalsPerMatch,
            Double assistsPerMatch,
            Double goalContribPerMatch,
            Double ownGoalsPerMatch,
            Double teamGoalsScoredPerMatch,
            Double teamGoalsConcededPerMatch,
            Map<String, PlayerFormatBreakdown> formatStats
    ) {}

    public record PlayerCareerTotals(
            int leaguesCount,
            int seasonsCount,
            int matchesPlayed,
            int wins,
            int draws,
            int losses,
            int goals,
            int assists,
            int ownGoals,
            int yellowCards,
            int redCards,
            double winRatio,
            double winPercentage,
            BigDecimal highestCurrentElo,
            int seasonTitlesCount,
            int cupTitlesCount,
            int matchesSinceIndividualStats,
            int matchesSinceOwnGoalsStats,
            int teamGoalsScored,
            int teamGoalsConceded,
            int cleanSheets,
            Double goalsPerMatch,
            Double assistsPerMatch,
            Double goalContribPerMatch,
            Double ownGoalsPerMatch,
            Double teamGoalsScoredPerMatch,
            Double teamGoalsConcededPerMatch
    ) {}

    public record PlayerCareerStatsResponse(
            String playerId,
            String alias,
            String imageUrl,
            boolean ownedByCurrentUser,
            LocalDateTime lastMatchAt,
            String lastMatchLeagueName,
            PlayerCareerTotals totals,
            List<PlayerLeagueCareerStats> leagues,
            List<PlayerRecentMatchDto> recentMatches,
            List<FunFact> funFacts,
            Map<String, PlayerFormatBreakdown> formatStats
    ) {}

    public enum MilestoneCategory {
        MATCHES,
        WINS,
        GOALS,
        ASSISTS
    }

    public enum DuoMilestoneCategory {
        MATCHES,
        WINS,
        TEAM_GOALS
    }

    public enum StreakType {
        WIN,
        UNBEATEN,
        SCORING
    }

    public record UpcomingMilestone(
            String playerId,
            String playerAlias,
            String imageUrl,
            MilestoneCategory category,
            int currentValue,
            int nextThreshold,
            int remaining,
            double progressPercent
    ) {}

    public record AchievedMilestone(
            String playerId,
            String playerAlias,
            String imageUrl,
            MilestoneCategory category,
            int threshold,
            LocalDateTime achievedAt,
            String matchId
    ) {}

    public record UpcomingDuoMilestone(
            String playerOneId,
            String playerOneAlias,
            String playerOneImageUrl,
            String playerTwoId,
            String playerTwoAlias,
            String playerTwoImageUrl,
            DuoMilestoneCategory category,
            int currentValue,
            int nextThreshold,
            int remaining,
            double progressPercent
    ) {}

    public record AchievedDuoMilestone(
            String playerOneId,
            String playerOneAlias,
            String playerOneImageUrl,
            String playerTwoId,
            String playerTwoAlias,
            String playerTwoImageUrl,
            DuoMilestoneCategory category,
            int threshold,
            LocalDateTime achievedAt,
            String matchId
    ) {}

    public record SeasonDebutant(
            String playerId,
            String playerAlias,
            String imageUrl,
            LocalDateTime debutAt,
            String matchId
    ) {}

    public record SeasonComeback(
            String playerId,
            String playerAlias,
            String imageUrl,
            int gapDays,
            LocalDate previousMatchDate,
            LocalDate returnDate,
            boolean onCouchOnly
    ) {}

    public record ActiveStreak(
            String playerId,
            String playerAlias,
            String imageUrl,
            StreakType type,
            int count,
            LocalDateTime lastMatchAt
    ) {}

    public record LeagueAnniversary(
            String playerId,
            String playerAlias,
            String imageUrl,
            int years,
            LocalDate firstMatchDate,
            LocalDate anniversaryDate,
            int daysOffset,
            int matchesPlayed
    ) {}

    public record LeagueMilestonesResponse(
            List<UpcomingMilestone> upcoming,
            List<AchievedMilestone> achievedInSeason,
            List<ActiveStreak> activeStreaks,
            List<LeagueAnniversary> anniversaries,
            List<UpcomingDuoMilestone> upcomingDuos,
            List<AchievedDuoMilestone> achievedDuos,
            List<SeasonDebutant> debutants,
            List<SeasonComeback> comebacks,
            List<String> presentTodayPlayerIds,
            List<String> seasonPlayerIds,
            boolean seasonFinished
    ) {}

    public record EloTimelineSeason(
            String seasonId,
            String name,
            String competitionType,
            String status,
            LocalDateTime firstMatchAt
    ) {}

    public record EloTimelinePoint(
            LocalDateTime date,
            BigDecimal elo,
            BigDecimal eloBefore,
            String seasonId,
            String matchId
    ) {}

    public record EloTimelineLine(
            String playerId,
            String alias,
            String imageUrl,
            List<EloTimelinePoint> points
    ) {}

    public record EloTimelineResponse(
            String leagueId,
            String competitionType,
            String matchFormat,
            List<EloTimelineSeason> seasons,
            List<EloTimelineLine> lines
    ) {}
}