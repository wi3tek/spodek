package pl.backend.spodek.dto;

public record AuthConfigResponse(
        String googleClientId,
        boolean localLoginEnabled,
        boolean useTeamShield,
        boolean cupEnabled,
        String playerAvatarShape
) {}
