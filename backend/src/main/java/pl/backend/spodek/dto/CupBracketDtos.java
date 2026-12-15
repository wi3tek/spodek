package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Kontrakty DTO dla silnika drabinki pucharowej, dwumeczów, karnych (PK), walkowerów i edycji w locie.
 */
public final class CupBracketDtos {

    private CupBracketDtos() {}

    public record CupBracketMatchDto(
            String matchId,
            Integer legNumber,
            boolean finished,
            int homeGoals,
            int awayGoals,
            String homeEntryId,
            String awayEntryId,
            String homeTeamId,
            String awayTeamId,
            Integer penaltyHomeGoals,
            Integer penaltyAwayGoals,
            String penaltyWinnerSide,
            LocalDateTime createdAt
    ) {}

    public record CupBracketSlotViewDto(
            String slotId,
            String round,
            int slotIndex,
            String tieId,
            String nextSlotId,
            String nextSlotSide,
            boolean twoLegged,
            String homeEntryId,
            String awayEntryId,
            String homeTeamId,
            String awayTeamId,
            Integer homeAssetId,
            Integer awayAssetId,
            String homeLogoUrl,
            String awayLogoUrl,
            TeamShieldDto homeShield,
            TeamShieldDto awayShield,
            String homeName,
            String awayName,
            List<String> homePlayerIds,
            List<String> awayPlayerIds,
            List<String> homePlayerImageUrls,
            List<String> awayPlayerImageUrls,
            boolean homeBye,
            boolean awayBye,
            boolean walkover,
            String walkoverReason,
            String walkoverNote,
            String winnerEntryId,
            String winnerSide,
            Integer aggregateHomeGoals,
            Integer aggregateAwayGoals,
            boolean tieResolved,
            boolean penaltiesRequired,
            Integer playedSeq,
            List<CupBracketMatchDto> matches
    ) {}

    public record CupBracketRoundDto(
            String round,
            int roundOrder,
            boolean twoLegged,
            List<CupBracketSlotViewDto> slots
    ) {}

    public record CupBracketResponse(
            String seasonId,
            String stageStructure,
            String bracketMode,
            boolean twoLeggedKnockout,
            boolean singleMatchFinal,
            boolean thirdPlaceMatch,
            boolean eloEnabled,
            boolean hasBracket,
            String championEntryId,
            String championName,
            String cupPlayerChampionId,
            String cupPlayerChampionAlias,
            String thirdPlaceEntryId,
            String thirdPlaceName,
            List<CupBracketRoundDto> rounds,
            boolean requiresTieResolution,
            List<CupStandingsDtos.CupTiedEntryDto> tiedEntries,
            List<CupStandingsDtos.CupTiedEntryDto> pendingTieBreakEntries
    ) {
        public CupBracketResponse withTieResolution(
                boolean requiresTieResolution,
                List<CupStandingsDtos.CupTiedEntryDto> tiedEntries
        ) {
            List<CupStandingsDtos.CupTiedEntryDto> safeEntries = tiedEntries != null ? tiedEntries : List.of();
            return new CupBracketResponse(
                    seasonId,
                    stageStructure,
                    bracketMode,
                    twoLeggedKnockout,
                    singleMatchFinal,
                    thirdPlaceMatch,
                    eloEnabled,
                    hasBracket,
                    championEntryId,
                    championName,
                    cupPlayerChampionId,
                    cupPlayerChampionAlias,
                    thirdPlaceEntryId,
                    thirdPlaceName,
                    rounds,
                    requiresTieResolution,
                    safeEntries,
                    requiresTieResolution ? safeEntries : List.of()
            );
        }
    }

    public record CupWalkoverRequest(
            @Size(max = 10) String winnerSide,
            @Size(max = 80) String winnerEntryId,
            @Size(max = 30) String reason,
            @Size(max = 200) String note,
            boolean clearExisting
    ) {}

    public record SwapCupBracketSlotsRequest(
            @NotBlank @Size(max = 80) String sourceSlotId,
            @NotBlank @Size(max = 10) String sourceSide,
            @NotBlank @Size(max = 80) String targetSlotId,
            @NotBlank @Size(max = 10) String targetSide
    ) {}

    public record UpdateCupSlotPairingRequest(
            @Size(max = 80) String homeEntryId,
            @Size(max = 80) String awayEntryId,
            boolean homeBye,
            boolean awayBye
    ) {}
}
