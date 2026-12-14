package pl.backend.spodek.dto;

import java.time.LocalDateTime;
import java.util.List;

public final class CupDrawDtos {
    private CupDrawDtos() {}

    public record CupDrawBallDto(
            String entryId,
            String teamId,
            Integer assetId,
            String logoUrl,
            TeamShieldDto shield,
            String displayName,
            List<String> playerIds,
            Integer potNumber,
            boolean drawn,
            String targetType,
            String targetId,
            String targetLabel,
            String targetSide
    ) {}

    public record CupDrawPotDto(
            int potNumber,
            boolean drawn,
            boolean current,
            int totalCount,
            int remainingCount,
            List<CupDrawBallDto> balls
    ) {}

    public record CupDrawGroupDto(
            String groupId,
            String name,
            int maxSize,
            List<CupDrawBallDto> entries
    ) {}

    public record CupDrawSlotDto(
            String slotId,
            String round,
            int slotIndex,
            CupDrawBallDto home,
            CupDrawBallDto away,
            boolean homeBye,
            boolean awayBye
    ) {}

    public record CupDrawLastBallDto(
            String entryId,
            String teamId,
            Integer assetId,
            String logoUrl,
            TeamShieldDto shield,
            String displayName,
            Integer potNumber,
            String targetType,
            String targetId,
            String targetLabel,
            String targetSide,
            int ballNumber,
            int totalBalls,
            LocalDateTime drawnAt
    ) {}

    public record CupDrawStateDto(
            String seasonId,
            String drawStatus,
            String stageStructure,
            String bracketMode,
            int potCount,
            List<Integer> drawnPots,
            List<String> drawnEntryIds,
            Integer currentPotNumber,
            int totalBalls,
            int drawnBalls,
            CupDrawLastBallDto lastDrawnBall,
            List<CupDrawPotDto> pots,
            List<CupDrawGroupDto> groups,
            List<CupDrawSlotDto> bracketSlots
    ) {}
}
