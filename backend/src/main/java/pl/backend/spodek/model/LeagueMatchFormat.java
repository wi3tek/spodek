package pl.backend.spodek.model;

import java.util.Locale;

public enum LeagueMatchFormat {
    ONE_VS_ONE,
    TWO_VS_TWO,
    MIXED;

    public static final LeagueMatchFormat DEFAULT = TWO_VS_TWO;

    /** Null, puste lub nieznane wartości => {@link #DEFAULT} (kompatybilność wsteczna). */
    public static LeagueMatchFormat fromString(String value) {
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
