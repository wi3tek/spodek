package pl.backend.spodek.dto;

import java.util.List;

/**
 * Kontrakty DTO dla terminarza pucharowego (faza grupowa + drabinka + projekcja + następny mecz).
 */
public final class CupScheduleDtos {

    private CupScheduleDtos() {}

    public record CupScheduleEntryDto(
            String entryId,
            String teamId,
            Integer assetId,
            String logoUrl,
            TeamShieldDto shield,
            String displayName,
            List<String> playerIds,
            List<String> playerImageUrls
    ) {}

    public record CupGroupFixtureDto(
            String fixtureId,
            int order,
            String groupId,
            String groupName,
            int matchday,
            String homeEntryId,
            String awayEntryId,
            CupScheduleEntryDto homeEntry,
            CupScheduleEntryDto awayEntry,
            String status,
            String matchId,
            Integer homeGoals,
            Integer awayGoals,
            String walkoverReason,
            String walkoverNote,
            Integer playedSeq
    ) {}

    public record CupBracketFixtureDto(
            String fixtureKey,
            String slotId,
            String round,
            int roundOrder,
            int slotIndex,
            String tieId,
            Integer legNumber,
            boolean twoLegged,
            boolean projected,
            String homeEntryId,
            String awayEntryId,
            CupScheduleEntryDto homeEntry,
            CupScheduleEntryDto awayEntry,
            boolean homeBye,
            boolean awayBye,
            boolean walkover,
            String walkoverReason,
            String walkoverNote,
            String status,
            String matchId,
            Integer homeGoals,
            Integer awayGoals,
            Integer penaltyHomeGoals,
            Integer penaltyAwayGoals,
            String penaltyWinnerSide,
            Integer playedSeq
    ) {}

    public record CupNextFixtureDto(
            String phase,
            String fixtureId,
            String groupId,
            String groupName,
            Integer matchday,
            String stage,
            String slotId,
            String tieId,
            Integer legNumber,
            boolean twoLegged,
            String homeEntryId,
            String awayEntryId,
            CupScheduleEntryDto homeEntry,
            CupScheduleEntryDto awayEntry
    ) {}

    public record CupScheduleResponse(
            String seasonId,
            String stageStructure,
            String bracketMode,
            String phase,
            boolean projected,
            List<CupGroupFixtureDto> groupFixtures,
            List<CupBracketFixtureDto> bracketFixtures,
            CupNextFixtureDto nextFixture,
            boolean requiresTieResolution,
            List<CupStandingsDtos.CupTiedEntryDto> tiedEntries,
            List<CupStandingsDtos.CupTiedEntryDto> pendingTieBreakEntries
    ) {}
}
