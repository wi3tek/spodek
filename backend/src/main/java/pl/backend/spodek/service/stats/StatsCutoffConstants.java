package pl.backend.spodek.service.stats;

import java.time.LocalDateTime;

/**
 * Centralne daty graniczne naliczania statystyk indywidualnych i samobójczych.
 */
public final class StatsCutoffConstants {

    public static final LocalDateTime INDIVIDUAL_STATS_START = LocalDateTime.of(2026, 7, 21, 0, 0, 0);
    public static final LocalDateTime OWN_GOALS_STATS_START = LocalDateTime.of(2026, 12, 1, 0, 0, 0);

    private StatsCutoffConstants() {}

    public static boolean isIndividualStatsEligible(LocalDateTime matchCreatedAt) {
        return matchCreatedAt != null && !matchCreatedAt.isBefore(INDIVIDUAL_STATS_START);
    }

    public static boolean isOwnGoalsStatsEligible(LocalDateTime matchCreatedAt) {
        return matchCreatedAt != null && !matchCreatedAt.isBefore(OWN_GOALS_STATS_START);
    }
}
