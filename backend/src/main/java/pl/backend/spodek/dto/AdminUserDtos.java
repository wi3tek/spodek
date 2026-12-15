package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;

import java.time.LocalDateTime;
import java.util.List;

public final class AdminUserDtos {

    private AdminUserDtos() {}

    public record LinkedPlayerSummary(
            String playerId,
            String alias
    ) {}

    public record UserSummaryResponse(
            String id,
            String email,
            String name,
            String role,
            String plan,
            boolean onboardingCompleted,
            String avatarUrl,
            LocalDateTime createdAt,
            long ownedLeaguesCount,
            List<LinkedPlayerSummary> linkedPlayers
    ) {}

    public record UpdateUserAccessRequest(
            @NotBlank(message = "Rola jest wymagana") String role,
            @NotBlank(message = "Plan jest wymagany") String plan
    ) {}

    public record LinkPlayerRequest(
            @NotBlank(message = "ID użytkownika jest wymagane") String userId,
            @NotBlank(message = "ID gracza jest wymagane") String playerId
    ) {}

    public record UserLookupResponse(
            String id,
            String name
    ) {}

    public record OrphanGuestResponse(
            String id,
            String alias,
            String imageUrl,
            long matchesCount,
            boolean inheritedGuest,
            String previousUserId,
            LocalDateTime unlinkedAt,
            LocalDateTime createdAt
    ) {}

    public record UpdateTeamShieldRequest(
            boolean useTeamShield
    ) {}

    public record TeamShieldSettingsResponse(
            boolean useTeamShield
    ) {}

    public record UpdatePlayerAvatarShapeRequest(
            @NotBlank(message = "Kształt avatara jest wymagany") String playerAvatarShape
    ) {}

    public record PlayerAvatarShapeSettingsResponse(
            String playerAvatarShape
    ) {}
}
