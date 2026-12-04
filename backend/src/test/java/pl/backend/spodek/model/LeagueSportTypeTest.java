package pl.backend.spodek.model;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertEquals;

class LeagueSportTypeTest {

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "CURLING", "unknown"})
    void nullEmptyOrUnknownSportTypeFallsBackToEaFc(String raw) {
        League league = League.builder().sportType(raw).build();
        assertEquals(SportType.EA_FC, league.getEffectiveSportType());
    }

    @Test
    void knownSportTypeIsResolvedCaseInsensitively() {
        League league = League.builder().sportType(" squash ").build();
        assertEquals(SportType.SQUASH, league.getEffectiveSportType());
    }

    @Test
    void defaultMaxPlayersPerSideIsFour() {
        assertEquals(4, SportType.DEFAULT.getMaxPlayersPerSide());
        assertEquals(4, League.builder().build().getEffectiveSportType().getMaxPlayersPerSide());
    }
}
