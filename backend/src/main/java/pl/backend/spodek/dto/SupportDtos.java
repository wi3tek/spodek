package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

public final class SupportDtos {

    private SupportDtos() {}

    public record CreateThreadRequest(
            @Size(max = 40) String type,
            @Size(max = 60, message = "Alias może mieć maksymalnie 60 znaków") String requestedPlayerAlias,
            @NotBlank(message = "Treść zgłoszenia jest wymagana")
            @Size(max = 1500, message = "Treść zgłoszenia może mieć maksymalnie 1500 znaków")
            String message
    ) {}

    public record ReplyRequest(
            @NotBlank(message = "Treść wiadomości jest wymagana")
            @Size(max = 1500, message = "Treść wiadomości może mieć maksymalnie 1500 znaków")
            String message
    ) {}

    public record LinkAndResolveRequest(
            @NotBlank(message = "Wybierz profil gracza do spięcia") String playerId,
            @Size(max = 1500) String replyMessage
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
