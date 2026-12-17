package pl.backend.spodek.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import pl.backend.spodek.model.Continent;
import pl.backend.spodek.model.LeagueMatchFormat;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Zbiór niemutowalnych kontraktów REST (Java record) oddzielających warstwę API od encji MongoDB (@Document).
 */
public final class RestDtos {

    private RestDtos() {}

    // ================= LEAGUES =================
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record LeagueUpsertRequest(
            @Size(max = 80) String name,
            @Size(max = 500) String description,
            @Size(max = 1024) String logoUrl,
            @Size(max = 30) String status,
            @Size(max = 30) String type,
            @Size(max = 20) String visibility,
            @Size(max = 20) String sportType
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TeamAliasRequest(
            @Size(max = 50) String alias
    ) {}

    // ================= SEASONS & CUPS =================
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CupEntryDto(
            String entryId,
            String teamId,
            @Size(max = 120) String displayName,
            List<String> playerIds,
            @Min(1) @Max(999) Integer seed,
            @Min(0) @Max(999) Integer groupOrder
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CupGroupConfigDto(
            @Size(max = 40) String groupId,
            @Size(max = 80) String name,
            @Min(1) @Max(128) Integer maxSize,
            @Size(max = 128) @Valid List<CupEntryDto> entries
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CupBracketSlotDto(
            String slotId,
            @Size(max = 40) String round,
            Integer slotIndex,
            String homeEntryId,
            String awayEntryId,
            String homeTeamId,
            String awayTeamId,
            @Size(max = 120) String homeName,
            @Size(max = 120) String awayName,
            List<String> homePlayerIds,
            List<String> awayPlayerIds,
            Boolean homeBye,
            Boolean awayBye,
            Boolean walkover,
            @Size(max = 30) String walkoverReason,
            @Size(max = 200) String walkoverNote,
            String winnerEntryId,
            String tieId,
            String nextSlotId,
            String nextSlotSide,
            Integer playedSeq
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CupDrawEventDto(
            String entryId,
            String displayName,
            String teamId,
            Integer potNumber,
            String targetType,
            String targetId,
            String targetLabel,
            String targetSide,
            int ballNumber,
            int totalBalls,
            LocalDateTime drawnAt
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CupConfigDto(
            @Size(max = 40) String presetId,
            @Size(max = 30) String bracketMode,
            LeagueMatchFormat matchFormat,
            @Size(max = 30) String playerFormat,
            @Size(max = 30) String stageStructure,
            @Size(max = 30) String bracketPairingMethod,
            @Min(2) @Max(64) Integer knockoutTargetSize,
            @Min(1) @Max(30) Integer swissRounds,
            Boolean thirdPlaceMatch,
            Boolean twoLeggedKnockout,
            Boolean singleMatchFinal,
            @Size(max = 30) String groupTieBreaker,
            @Size(max = 30) String crossGroupRankingMethod,
            Boolean eloEnabled,
            Boolean playerTableEnabled,
            @Size(max = 30) String playerTableSortBy,
            @Min(2) @Max(8) Integer potCount,
            @Size(max = 256) Map<String, Integer> potByEntryId,
            @Size(max = 30) String drawStatus,
            @Size(max = 16) List<Integer> drawnPots,
            @Size(max = 256) List<String> drawnEntryIds,
            CupDrawEventDto lastDrawEvent,
            @Size(max = 32) @Valid List<CupGroupConfigDto> cupGroups,
            @Size(max = 256) @Valid List<CupBracketSlotDto> cupBracketSlots,
            @Size(max = 256) @Valid List<CupEntryDto> entries
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record SeasonUpsertRequest(
            @Size(max = 80) String name,
            String leagueId,
            @Size(max = 30) String status,
            @Size(max = 1024) String image,
            Boolean uniqueTeams,
            @Min(0) @Max(200) Integer minPlayerMatchAmount,
            @Size(max = 1024) String logoUrl,
            @Size(max = 40) String matchmakingMode,
            LocalDateTime endDate,
            @Size(max = 100) Set<String> editorUserIds,
            @Size(max = 20) String competitionType,
            @Valid CupConfigDto cupConfig,
            @Size(max = 20) String matchFormat,
            @Size(max = 20) String tableSortBy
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
            LocalDateTime lastMatchAt,
            String competitionType,
            String matchFormat,
            String tableSortBy,
            CupConfigDto cupConfig,
            boolean hasPlayedMatches,
            String cupChampionName,
            String cupPlayerChampionId,
            String cupPlayerChampionAlias,
            boolean participating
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
            @Size(max = 50) List<@Size(max = 500) String> comments,
            @Size(max = 40) String cupStage,
            @Size(max = 40) String cupGroupId,
            @Size(max = 80) String cupFixtureId,
            @Size(max = 80) String cupTieId,
            @Min(1) @Max(2) Integer legNumber,
            @Min(0) @Max(99) Integer penaltyHomeGoals,
            @Min(0) @Max(99) Integer penaltyAwayGoals,
            @Size(max = 10) String penaltyWinnerSide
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
            List<MilestoneEventDto> milestones,
            String cupStage,
            String cupGroupId,
            String cupFixtureId,
            String cupTieId,
            Integer legNumber,
            Integer penaltyHomeGoals,
            Integer penaltyAwayGoals,
            String penaltyWinnerSide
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
            @NotBlank @Size(max = 24) String alias,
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
            @NotBlank @Size(max = 24) String alias,
            @Size(max = 1024) String imageUrl
    ) {}

    public record MyPlayerLeagueBadge(
            String leagueId,
            String leagueName,
            long matchesCount,
            BigDecimal currentElo,
            BigDecimal currentElo2v2,
            BigDecimal currentElo1v1,
            int matchesInFormat2v2,
            int matchesInFormat1v1,
            boolean eloProvisional2v2,
            boolean eloProvisional1v1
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
            @Size(max = 80) String countryPl,
            @Size(max = 80) String countryEn,
            Continent continent,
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
            @Size(max = 80) String countryPl,
            @Size(max = 80) String countryEn,
            Continent continent,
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
            String countryPl,
            String countryEn,
            Continent continent,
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
