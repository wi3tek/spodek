package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;

import java.time.LocalDateTime;
import java.util.List;

public final class SupportDtos {

    private SupportDtos() {}

    public record CreateThreadRequest(
            String type,
            String requestedPlayerAlias,
            @NotBlank(message = "Treść zgłoszenia jest wymagana") String message
    ) {}

    public record ReplyRequest(
            @NotBlank(message = "Treść wiadomości jest wymagana") String message
    ) {}

    public record LinkAndResolveRequest(
            @NotBlank(message = "Wybierz profil gracza do spięcia") String playerId,
            String replyMessage
    ) {}

    public record ThreadMessageDto(
            String senderId,
            String senderName,
            String senderRole,
            String text,
            LocalDateTime createdAt
    ) {}

    public record SupportThreadResponse(
            String id,
            String userId,
            String userEmail,
            String userName,
            String type,
            String requestedPlayerAlias,
            String status,
            boolean unreadByAdmin,
            boolean unreadByUser,
            String linkedPlayerId,
            List<ThreadMessageDto> messages,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {}
}
