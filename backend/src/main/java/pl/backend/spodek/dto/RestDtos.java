package pl.backend.spodek.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

/**
 * Zbiór niemutowalnych kontraktów REST (Java record) oddzielających warstwę API od encji MongoDB (@Document).
 */
public final class RestDtos {

    private RestDtos() {}

    // ================= LEAGUES =================
    public record LeagueUpsertRequest(
            @Size(max = 80) String name,
            @Size(max = 500) String description,
            @Size(max = 1024) String logoUrl,
            @Size(max = 30) String status,
            @Size(max = 30) String type,
            @Size(max = 20) String visibility,
            @Size(max = 20) String sportType,
            @Size(max = 20) String matchFormat
    ) {}

    public record TeamAliasRequest(
            @Size(max = 50) String alias
    ) {}

    // ================= SEASONS =================
    public record SeasonUpsertRequest(
            @Size(max = 80) String name,
            String leagueId,
            @Size(max = 30) String status,
            @Size(max = 1024) String image,
            boolean uniqueTeams,
            @Min(0) @Max(200) Integer minPlayerMatchAmount,
            @Size(max = 1024) String logoUrl,
            @Size(max = 40) String matchmakingMode,
            LocalDateTime endDate,
            Set<String> editorUserIds
    ) {}

    public record SeasonResponse(
            String id,
            String name,
            String leagueId,
            String status,
            String liveCode,
            LocalDateTime startDate,
            LocalDateTime endDate,
            String image,
            boolean uniqueTeams,
            Integer minPlayerMatchAmount,
            Integer leagueSeasonCount,
            String logoUrl,
            String matchmakingMode,
            Set<String> editorUserIds,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            LocalDateTime lastMatchAt
    ) {}

    // ================= MATCHES =================
    public record MatchPlayerInput(
            String playerId,
            @Min(0) @Max(20) int yellowCards,
            @Min(0) @Max(20) int redCards,
            @Min(0) @Max(99) int goals,
            @Min(0) @Max(20) int ownGoals,
            @Min(0) @Max(99) int assists
    ) {}

    public record MatchSideInput(
            String teamId,
            @Min(0) @Max(99) int goals,
            @Valid List<MatchPlayerInput> players
    ) {}

    public record MatchUpsertRequest(
            String seasonId,
            @Min(1) @Max(999) int matchweek,
            @Valid MatchSideInput homeSide,
            @Valid MatchSideInput awaySide,
            boolean finished,
            List<String> comments
    ) {}

    public record MatchPlayerResponse(
            String playerId,
            int yellowCards,
            int redCards,
            int goals,
            int ownGoals,
            int assists,
            BigDecimal liveRating,
            BigDecimal liveRatingDifference
    ) {}

    public record MatchSideResponse(
            String teamId,
            int goals,
            List<MatchPlayerResponse> players
    ) {}

    public record MatchResponse(
            String id,
            String seasonId,
            String leagueId,
            int matchweek,
            MatchSideResponse homeSide,
            MatchSideResponse awaySide,
            boolean finished,
            List<String> comments,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            List<MilestoneEventDto> milestones
    ) {}

    public record MatchweekResponse(
            String id,
            String seasonId,
            int matchweek,
            List<String> presentPlayerIds,
            boolean finished
    ) {}

    // ================= PLAYERS =================
    public record PlayerUpsertRequest(
            @NotBlank @Size(max = 40) String alias,
            @Size(max = 1024) String imageUrl,
            String leagueId
    ) {}

    public record PlayerResponse(
            String id,
            String alias,
            String imageUrl,
            String leagueId,
            String userId,
            boolean verifiedAccount,
            String managedByUserId,
            String managedByAlias,
            boolean inheritedGuest,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {}

    public record SelfPlayerUpsertRequest(
            @NotBlank @Size(max = 40) String alias,
            @Size(max = 1024) String imageUrl
    ) {}

    public record MyPlayerLeagueBadge(
            String leagueId,
            String leagueName,
            long matchesCount,
            BigDecimal currentElo
    ) {}

    public record MyPlayerResponse(
            String id,
            String alias,
            String imageUrl,
            long matchesCount,
            int wins,
            int draws,
            int losses,
            int goals,
            int assists,
            List<MyPlayerLeagueBadge> leagues
    ) {}

    public record MyPlayersOverviewResponse(
            int maxAllowed,
            boolean unlimited,
            boolean canCreateMore,
            String plan,
            int maxManagedGuests,
            long managedGuestsCount,
            long inheritedGuestsCount,
            List<MyPlayerResponse> players
    ) {}

    // ================= TEAMS =================
    public record TeamUpsertRequest(
            Integer assetId,
            @NotBlank @Size(max = 80) String name,
            @Size(max = 80) String namePl,
            @Size(max = 80) String nameEn,
            @Size(max = 50) String alias,
            @Min(0) @Max(3) Integer type,
            @Size(max = 80) String country,
            @Size(max = 1024) String logoUrl,
            @Min(1) @Max(99) Integer attackRating,
            @Min(1) @Max(99) Integer midfieldRating,
            @Min(1) @Max(99) Integer defenseRating,
            @Min(1) @Max(99) Integer overallRating,
            Double longitude,
            Double latitude,
            Integer internationalPrestige,
            String primaryColor,
            String secondaryColor,
            String tertiaryColor,
            String quaternaryColor,
            String quinaryColor,
            @Size(max = 32) String shapeType,
            @Size(max = 32) String patternType,
            @Size(max = 32) String topElement,
            @Size(max = 32) String centerElement,
            String topElementColor,
            String centerElementColor,
            @Size(max = 3) String centerText,
            @Size(max = 20) String borderStyle,
            @Min(1) @Max(10) Integer shieldVersion
    ) {}

    public record QuickTeamCreateRequest(
            @NotBlank @Size(max = 80) String name,
            @Size(max = 50) String alias,
            @Min(0) @Max(3) Integer type,
            @Size(max = 80) String country,
            @Size(max = 1024) String logoUrl,
            @Min(1) @Max(10) Integer attackScale,
            @Min(1) @Max(10) Integer midfieldScale,
            @Min(1) @Max(10) Integer defenseScale
    ) {}

    public record TeamResponse(
            String id,
            Integer assetId,
            String name,
            String namePl,
            String nameEn,
            String alias,
            Integer type,
            String country,
            String logoUrl,
            Integer attackRating,
            Integer midfieldRating,
            Integer defenseRating,
            Integer overallRating,
            Double longitude,
            Double latitude,
            Integer internationalPrestige,
            String primaryColor,
            String secondaryColor,
            String tertiaryColor,
            String quaternaryColor,
            String quinaryColor,
            String shapeType,
            String patternType,
            String topElement,
            String centerElement,
            String topElementColor,
            String centerElementColor,
            String centerText,
            String borderStyle,
            Integer shieldVersion
    ) {}
}
