package pl.backend.spodek.dto;

import java.time.LocalDateTime;

public record MilestoneEventDto(
        String id,
        String playerId,
        String playerAlias,
        String imageUrl,
        String category,
        int threshold,
        String message,
        LocalDateTime achievedAt
) {}
