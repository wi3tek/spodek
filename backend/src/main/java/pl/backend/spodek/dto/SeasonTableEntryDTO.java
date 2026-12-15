package pl.backend.spodek.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class SeasonTableEntryDTO {
    private String playerId;
    private String imageUrl;
    private String alias;
    private int matchesPlayed;
    private int points;
    private int wins;
    private int draws;
    private int losses;
    private int goalsScored;
    private int goalsLost;
    private int goalDifference;
    private int individualGoals;
    private int matchesSinceIndividualStats;
    private int matchesSinceOwnGoalsStats;
    private int yellowCards;
    private int redCards;
    private int assists;
    private int ownGoals;
    private BigDecimal winRatio;
    private BigDecimal currentElo;
    private BigDecimal eloDifference;
    private int matchesInFormat;
    private boolean eloProvisional;
    private Integer rank;
    private boolean qualified = true;
    private boolean debutant = false;

    private List<PlayerMatchSnapshot> history = new ArrayList<>();

    @Data
    @AllArgsConstructor
    @NoArgsConstructor
    public static class PlayerMatchSnapshot {
        private int matchweek;        // Do skoków co kolejkę
        private int globalMatchIndex; // Do skoków mecz po meczu
        private int points;
        private BigDecimal winRatio;
        private BigDecimal elo;
    }
}