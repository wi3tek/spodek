package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

public final class ClaimDtos {

    private ClaimDtos() {}

    public record PushClaimRequest(
            @NotBlank String playerId,
            @NotBlank String friendUserId,
            @Size(max = 24) String chosenAlias
    ) {}

    public record PullClaimRequest(
            @NotBlank String playerId,
            @Size(max = 24) String chosenAlias
    ) {}

    public record AcceptClaimRequest(@Size(max = 24) String chosenAlias) {}

    public record UndoableClaimResponse(
            String playerId,
            String playerAlias,
            String claimantUserId,
            String claimantName,
            LocalDateTime claimedAt,
            LocalDateTime undoUntil
    ) {}

    public record ClaimResponse(
            String id,
            String playerId,
            String playerAlias,
            String guestBaseAlias,
            List<String> guestLeagueAliases,
            String playerBId,
            String direction,
            String managerUserId,
            String managerName,
            String managerEmail,
            String claimantUserId,
            String claimantName,
            String claimantEmail,
            String status,
            String resolution,
            String chosenAlias,
            LocalDateTime expiresAt,
            LocalDateTime resolvedAt,
            LocalDateTime createdAt
    ) {}
}
