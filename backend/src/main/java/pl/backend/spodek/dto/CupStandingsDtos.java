package pl.backend.spodek.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.math.BigDecimal;
import java.util.List;

/**
 * Kontrakty DTO dla tabel grupowych, rankingu 2./3. miejsc, fazy ligowej Swiss oraz generowania par drabinki.
 */
public final class CupStandingsDtos {

    private CupStandingsDtos() {}

    public record CupStandingRowDto(
            String entryId,
            String teamId,
            Integer assetId,
            String logoUrl,
            TeamShieldDto shield,
            String displayName,
            List<String> playerIds,
            List<String> playerImageUrls,
            Integer seed,
            int position,
            int played,
            int wins,
            int draws,
            int losses,
            int goalsFor,
            int goalsAgainst,
            int goalDifference,
            int points,
            BigDecimal ppg,
            BigDecimal gdPerMatch,
            BigDecimal gfPerMatch,
            String qualificationStatus,
            String swissZone,
            boolean qualified
    ) {}

    public record CupGroupStandingsDto(
            String groupId,
            String name,
            int maxSize,
            int actualSize,
            int directQualifiersCount,
            List<CupStandingRowDto> standings
    ) {}

    public record CupCrossGroupRowDto(
            int position,
            String groupId,
            String groupName,
            int groupRank,
            String entryId,
            String teamId,
            Integer assetId,
            String logoUrl,
            TeamShieldDto shield,
            String displayName,
            List<String> playerIds,
            List<String> playerImageUrls,
            Integer seed,
            int played,
            int wins,
            int draws,
            int losses,
            int goalsFor,
            int goalsAgainst,
            int goalDifference,
            int points,
            BigDecimal ppg,
            BigDecimal gdPerMatch,
            BigDecimal gfPerMatch,
            boolean qualified,
            boolean adjustedByDropLast,
            List<String> droppedOpponentNames
    ) {}

    public record CupCrossGroupRankingDto(
            Integer targetRank,
            int qualifyingSlots,
            String method,
            boolean mixedGroupSizes,
            int minGroupSize,
            List<CupCrossGroupRowDto> entries
    ) {}

    public record CupTiedEntryDto(
            String entryId,
            String groupId,
            String groupName,
            String teamId,
            Integer assetId,
            String logoUrl,
            TeamShieldDto shield,
            String displayName,
            List<String> playerIds,
            int points,
            int goalDifference,
            int goalsFor,
            int played,
            String tieContext,
            String tieContextLabel,
            int fromPosition,
            int toPosition,
            int qualifyingCutoff
    ) {}

    public record CupStandingsResponse(
            String seasonId,
            String stageStructure,
            int knockoutTargetSize,
            String groupTieBreaker,
            String crossGroupRankingMethod,
            int swissDirectLimit,
            int swissPlayoffLimit,
            boolean hasExistingBracket,
            List<CupGroupStandingsDto> groups,
            CupCrossGroupRankingDto crossGroupRanking,
            List<CupStandingRowDto> swissStandings,
            List<RestDtos.CupBracketSlotDto> suggestedSlots,
            boolean requiresTieResolution,
            List<CupTiedEntryDto> tiedEntries,
            List<CupTiedEntryDto> pendingTieBreakEntries
    ) {}

    public record GenerateCupBracketRequest(
            @Valid List<RestDtos.CupBracketSlotDto> slots,
            boolean overwriteExisting
    ) {}

    public record ResolveCupTieRequest(
            @NotEmpty List<@NotBlank String> entryIds,
            boolean overwriteExisting
    ) {}
}
