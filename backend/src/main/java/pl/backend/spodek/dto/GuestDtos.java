package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;

import java.time.LocalDateTime;

public final class GuestDtos {

    private GuestDtos() {}

    public record ManagedGuestResponse(
            String id,
            String name,
            String alias,
            String imageUrl,
            long matchesCount,
            String managedByUserId,
            LocalDateTime createdAt
    ) {}

    public record TransferManagementRequest(@NotBlank String toUserId) {}

    public record ReassignManagerRequest(@NotBlank String newManagerId) {}
}
