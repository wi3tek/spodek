package pl.backend.spodek.dto;

import java.time.LocalDateTime;
import java.util.List;

public final class SocialDtos {

    private SocialDtos() {}

    public record NotificationItem(
            String id,
            String type,
            String title,
            String message,
            String leagueId,
            String seasonId,
            String link,
            boolean read,
            LocalDateTime createdAt
    ) {}

    public record NotificationListResponse(
            long unreadCount,
            List<NotificationItem> items
    ) {}

    public record FriendPlayerBadge(
            String playerId,
            String alias,
            String imageUrl
    ) {}

    public record FriendUserSummary(
            String friendshipId,
            String userId,
            String userName,
            String avatarUrl,
            String status,
            boolean incoming,
            LocalDateTime since,
            List<FriendPlayerBadge> players
    ) {}

    public record FriendCandidateDto(
            String userId,
            String userName,
            String avatarUrl,
            List<FriendPlayerBadge> players,
            List<String> sharedLeagues
    ) {}

    public record FriendsOverviewResponse(
            List<FriendUserSummary> friends,
            List<FriendUserSummary> incomingRequests,
            List<FriendUserSummary> outgoingRequests,
            List<FriendCandidateDto> suggestions
    ) {}

    public record SendFriendRequestBody(
            @jakarta.validation.constraints.Size(max = 64) String targetUserId,
            @jakarta.validation.constraints.Size(max = 64) String targetPlayerId
    ) {}

    public record PushConfigResponse(
            boolean enabled,
            String publicKey
    ) {}

    public record PushKeys(
            @jakarta.validation.constraints.NotBlank String p256dh,
            @jakarta.validation.constraints.NotBlank String auth
    ) {}

    public record PushSubscriptionRequest(
            @jakarta.validation.constraints.NotBlank String endpoint,
            @jakarta.validation.Valid @jakarta.validation.constraints.NotNull PushKeys keys
    ) {}

    public record PushUnsubscribeRequest(
            @jakarta.validation.constraints.NotBlank String endpoint
    ) {}
}
