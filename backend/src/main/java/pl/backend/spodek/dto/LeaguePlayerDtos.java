package pl.backend.spodek.dto;

import java.time.LocalDateTime;
import java.util.List;

public final class LeaguePlayerDtos {

    private LeaguePlayerDtos() {}

    public record LeaguePlayerEntry(
            String id,
            String alias,
            String imageUrl,
            String leagueId,
            String userId,
            boolean global,
            long matchesCount,
            LocalDateTime lastMatchAt,
            String friendshipStatus,
            String friendshipId,
            boolean canInviteFriend,
            String leagueAlias,
            boolean canEditLeagueAlias,
            boolean verifiedAccount,
            String managedByAlias,
            boolean inheritedGuest
    ) {}

    public record LeagueCandidateUser(
            String userId,
            String name,
            String avatarUrl,
            boolean friend,
            boolean hasPlayer,
            String playerId,
            String playerAlias,
            boolean alreadyInLeague
    ) {}

    public record PagedResponse<T>(
            List<T> content,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) {}

    public record SharedLeaguePreview(
            String id,
            String name,
            String description,
            String logoUrl,
            String visibility,
            String shareCode,
            LocalDateTime lastMatchAt
    ) {}
}