package pl.backend.spodek.model;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/**
 * Kategoria drużyny zapisywana liczbowo w bazie dla spójności i lekkiego filtrowania.
 */
@Getter
@RequiredArgsConstructor
public enum TeamType {
    CLUB(0, "Klub męski"),
    NATIONAL_TEAM(1, "Reprezentacja męska"),
    WOMEN_CLUB(2, "Klub kobiecy"),
    WOMEN_NATIONAL_TEAM(3, "Reprezentacja kobieca");

    private final int code;
    private final String labelPl;

    public boolean isNationalTeam() {
        return this == NATIONAL_TEAM || this == WOMEN_NATIONAL_TEAM;
    }

    public boolean isWomen() {
        return this == WOMEN_CLUB || this == WOMEN_NATIONAL_TEAM;
    }

    public static TeamType fromCode(Integer code) {
        if (code == null) {
            return CLUB;
        }
        for (TeamType value : values()) {
            if (value.code == code) {
                return value;
            }
        }
        return CLUB;
    }
}
