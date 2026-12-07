package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;

import java.time.LocalDateTime;
import java.util.List;

public final class GuestDtos {

    private GuestDtos() {}

    public record ManagedGuestResponse(
            String id,
            String alias,
            String imageUrl,
            long matchesCount,
            String managedByUserId,
            boolean inheritedGuest,
            LocalDateTime createdAt
    ) {}

    public record GuestListResponse(
            int maxManagedGuests,
            long managedGuestsCount,
            long inheritedGuestsCount,
            boolean unlimited,
            List<ManagedGuestResponse> guests
    ) {}

    public record TransferManagementRequest(@NotBlank String toUserId) {}

    public record ReassignManagerRequest(@NotBlank String newManagerId) {}
}
