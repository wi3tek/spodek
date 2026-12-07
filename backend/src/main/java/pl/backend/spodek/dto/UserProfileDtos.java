package pl.backend.spodek.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

public final class UserProfileDtos {

    private UserProfileDtos() {}

    public record UpdateProfileRequest(
            @NotBlank(message = "Nazwa użytkownika jest wymagana")
            @Size(min = 2, max = 40, message = "Nazwa musi mieć od 2 do 40 znaków")
            String name,
            String avatarUrl
    ) {}

    public record TransferCandidate(
            String userId,
            String userName,
            String alias
    ) {}

    public record LeagueDeleteItem(
            String leagueId,
            String leagueName,
            long seasonsCount,
            List<TransferCandidate> transferCandidates
    ) {}

    public record DeleteAccountPreviewResponse(
            long emptyOwnedLeaguesCount,
            List<LeagueDeleteItem> leaguesWithMatches,
            long linkedPlayersCount,
            long managedGuestsCount
    ) {}

    public enum LeagueAction {
        TRANSFER_OWNER,
        ARCHIVE_PUBLIC,
        DELETE_ALL
    }

    public record DeleteAccountRequest(
            LeagueAction leagueAction,
            Map<String, String> transferTargets
    ) {}

    public record AccountLimitsResponse(
            String plan,
            boolean unlimited,
            int maxOwnedLeagues,
            long ownedLeaguesCount,
            int maxSeasonsPerLeague,
            int maxLeagueRoster,
            int maxGuests,
            long managedGuestsCount,
            long inheritedGuestsCount,
            int maxEditorsPerSeason,
            int maxMatchesPerDay
    ) {}
}
