package pl.backend.spodek.model;

import com.fasterxml.jackson.annotation.JsonCreator;
import lombok.Getter;
import lombok.RequiredArgsConstructor;

import java.util.Locale;

/**
 * Kontynent przypisany do drużyny (w MongoDB zapisywany jako nazwa stałej enum).
 */
@Getter
@RequiredArgsConstructor
public enum Continent {
    EUROPE("Europa"),
    SOUTH_AMERICA("Ameryka Południowa"),
    NORTH_AMERICA("Ameryka Północna"),
    AFRICA("Afryka"),
    ASIA("Azja"),
    OCEANIA("Oceania"),
    OTHER("Inne");

    private final String labelPl;

    @JsonCreator
    public static Continent fromValue(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return Continent.valueOf(raw.trim().toUpperCase(Locale.ROOT));
    }
}
