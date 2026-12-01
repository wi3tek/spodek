package pl.backend.spodek.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

import java.math.BigDecimal;
import java.util.List;

public class MatchmakingDto {

    public record Request(
            @NotBlank(message = "seasonId jest wymagany")
            String seasonId,
            @Min(value = 1, message = "Numer kolejki musi być >= 1")
            int matchweek,
            String modeOverride
    ) {
        public Request(String seasonId, int matchweek) {
            this(seasonId, matchweek, null);
        }
    }

    public record PlayerInfo(
            String playerId,
            String alias,
            BigDecimal currentElo,
            int matchesPlayedToday
    ) {}

    public record Suggestion(
            List<PlayerInfo> homePlayers,
            List<PlayerInfo> awayPlayers,
            double matchScore,
            String matchReason
    ) {}
}
