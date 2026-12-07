package pl.backend.spodek.model;

import lombok.Getter;

import java.util.Locale;

@Getter
public enum SportType {
    EA_FC(4, true),
    NBA(4, true),
    SQUASH(4, true),
    FOOTBALL(4, false);

    public static final SportType DEFAULT = EA_FC;

    private final int maxPlayersPerSide;
    private final boolean playerEloEnabled;

    SportType(int maxPlayersPerSide, boolean playerEloEnabled) {
        this.maxPlayersPerSide = maxPlayersPerSide;
        this.playerEloEnabled = playerEloEnabled;
    }

    /** Null, puste lub nieznane wartości => {@link #DEFAULT}. */
    public static SportType fromString(String value) {
        if (value == null || value.isBlank()) {
            return DEFAULT;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return DEFAULT;
        }
    }
}
