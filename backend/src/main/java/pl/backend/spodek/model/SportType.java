package pl.backend.spodek.model;

import lombok.Getter;

import java.util.Locale;

@Getter
public enum SportType {
    EA_FC(4),
    NBA(4),
    SQUASH(4),
    FOOTBALL(4);

    public static final SportType DEFAULT = EA_FC;

    private final int maxPlayersPerSide;

    SportType(int maxPlayersPerSide) {
        this.maxPlayersPerSide = maxPlayersPerSide;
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
