package pl.backend.spodek.matchmaking.model;

import pl.backend.spodek.model.Season;

import java.util.List;
import java.util.Map;

public record MatchContext(
        PlayerContext home1, PlayerContext home2,
        PlayerContext away1, PlayerContext away2,
        List<String> benchIds,
        Map<String, PlayerContext> contextMap,
        String matchmakingMode
) {
    public boolean isOneVsOne() {
        return home2 == null && away2 == null;
    }

    public List<PlayerContext> getAllPlayers() {
        return isOneVsOne()
                ? List.of(home1, away1)
                : List.of(home1, home2, away1, away2);
    }

    public String getEffectiveMode() {
        return matchmakingMode != null ? matchmakingMode : Season.MATCHMAKING_FAIR_MIX;
    }
}