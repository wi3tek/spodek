package pl.backend.spodek.model;

import java.util.Locale;

public enum LeagueMatchFormat {
    ONE_VS_ONE,
    TWO_VS_TWO;

    public static final LeagueMatchFormat DEFAULT = TWO_VS_TWO;

    /** Null, puste, historyczne MIXED lub nieznane wartości => {@link #DEFAULT}. */
    public static LeagueMatchFormat fromString(String value) {
        if (value == null || value.isBlank()) {
            return DEFAULT;
        }
        String normalized = value.trim().toUpperCase(Locale.ROOT);
        if ("ONE_VS_ONE".equals(normalized) || "1V1".equals(normalized)) {
            return ONE_VS_ONE;
        }
        return TWO_VS_TWO;
    }
}