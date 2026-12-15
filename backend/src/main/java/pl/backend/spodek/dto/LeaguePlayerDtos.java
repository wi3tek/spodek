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
            boolean inheritedGuest,
            String globalAlias
    ) {}

    public record LeagueAddablePlayerDto(
            String type,
            String playerId,
            String userId,
            String name,
            String leagueAlias,
            String managedByAlias,
            boolean alreadyInLeague,
            boolean nameConflictInLeague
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