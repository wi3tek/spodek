package pl.backend.spodek.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.backend.spodek.dto.SeasonTableEntryDTO;
import pl.backend.spodek.model.LeagueMatchFormat;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SeasonServiceTableTest {

    @Mock
    private SeasonRepository seasonRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private AdminService adminService;
    @Mock
    private PlayerRatingHistoryRepository ratingHistoryRepository;
    @Mock
    private LeagueRepository leagueRepository;
    @Mock
    private LeagueAccessService accessService;

    @InjectMocks
    private SeasonService seasonService;

    @Test
    @DisplayName("getSeasonTable zwraca pustą listę dla sezonu bez meczów")
    void shouldReturnEmptyTableWhenNoMatches() {
        when(matchRepository.findBySeasonId("s1")).thenReturn(List.of());

        List<SeasonTableEntryDTO> result = seasonService.getSeasonTable("s1");
        assertTrue(result.isEmpty());
    }

    @ParameterizedTest(name = "Wynik ({0}:{1}) daje punkty {2} i winRatio {3}")
    @CsvSource({
            "3, 1, 3, 3.00",
            "2, 2, 1, 1.00",
            "0, 2, 0, 0.00"
    })
    void shouldAwardCorrectPointsAndWinRatio(int homeGoals, int awayGoals, int expectedHomePts, String expectedRatio) {
        Match m = match("m1", "l1", "s1", LocalDateTime.now(), homeGoals, awayGoals,
                stats("p1", homeGoals, 1, 0), stats("p2", awayGoals, 0, 0));

        when(matchRepository.findBySeasonId("s1")).thenReturn(List.of(m));
        when(adminService.getPlayersMapForLeague(org.mockito.ArgumentMatchers.any())).thenReturn(Map.of("p1", player("p1", "Tomek"), "p2", player("p2", "Marek")));
        when(ratingHistoryRepository.findByLeagueIdAndFormatOrLegacyDefaultOrderByLastMatchAtAsc(
                "l1", LeagueMatchFormat.DEFAULT.name()))
                .thenReturn(List.of());

        List<SeasonTableEntryDTO> table = seasonService.getSeasonTable("s1");
        SeasonTableEntryDTO homeEntry = table.stream().filter(e -> "p1".equals(e.getPlayerId())).findFirst().orElseThrow();

        assertEquals(expectedHomePts, homeEntry.getPoints());
        assertEquals(new BigDecimal(expectedRatio), homeEntry.getWinRatio());
        assertEquals(homeGoals - awayGoals, homeEntry.getGoalDifference());
    }

    @Test
    @DisplayName("getSeasonTable poprawnie agreguje statystyki, samobóje, ELO i sortuje po winRatio -> pkt -> bilans")
    void shouldComputeStandingsSortingAndHistorySnapshots() {
        LocalDateTime t1 = LocalDateTime.of(2026, 12, 1, 18, 0);
        LocalDateTime t2 = LocalDateTime.of(2026, 12, 1, 19, 0);

        Match m1 = match("m1", "l1", "s1", t1, 3, 1, stats("p1", 2, 1, 0), stats("p2", 1, 0, 1));
        Match m2 = match("m2", "l1", "s1", t2, 1, 1, stats("p2", 1, 0, 0), stats("p3", 1, 0, 0));

        PlayerRatingHistory rh1 = PlayerRatingHistory.builder()
                .matchId("m1").playerId("p1").ratingAfter(BigDecimal.valueOf(1024)).ratingDifference(BigDecimal.valueOf(24)).build();
        PlayerRatingHistory rh2 = PlayerRatingHistory.builder()
                .matchId("m1").playerId("p2").ratingAfter(BigDecimal.valueOf(976)).ratingDifference(BigDecimal.valueOf(-24)).build();

        when(matchRepository.findBySeasonId("s1")).thenReturn(List.of(m2, m1));
        when(adminService.getPlayersMapForLeague(org.mockito.ArgumentMatchers.any())).thenReturn(Map.of(
                "p1", player("p1", "Tomek"),
                "p2", player("p2", "Marek")
        ));
        when(ratingHistoryRepository.findByLeagueIdAndFormatOrLegacyDefaultOrderByLastMatchAtAsc(
                "l1", LeagueMatchFormat.DEFAULT.name()))
                .thenReturn(List.of(rh1, rh2));
        List<SeasonTableEntryDTO> table = seasonService.getSeasonTable("s1");

        assertEquals(3, table.size());
        assertEquals("p1", table.get(0).getPlayerId());
        assertEquals(new BigDecimal("3.00"), table.get(0).getWinRatio());
        assertEquals(BigDecimal.valueOf(1024), table.get(0).getCurrentElo());

        assertEquals("p3", table.get(1).getPlayerId());
        assertEquals("Nieznany", table.get(1).getAlias());
        assertEquals(new BigDecimal("1.00"), table.get(1).getWinRatio());
        assertEquals(BigDecimal.valueOf(1000), table.get(1).getCurrentElo());

        SeasonTableEntryDTO p2 = table.get(2);
        assertEquals("p2", p2.getPlayerId());
        assertEquals(2, p2.getMatchesPlayed());
        assertEquals(1, p2.getPoints());
        assertEquals(1, p2.getOwnGoals());
        assertEquals(2, p2.getHistory().size());
        assertEquals(BigDecimal.valueOf(976), p2.getHistory().get(0).getElo());
    }

    private Player player(String id, String alias) {
        Player p = new Player();
        p.setId(id);
        p.setAlias(alias);
        return p;
    }

    private Match.PlayerStats stats(String playerId, int goals, int assists, int ownGoals) {
        Match.PlayerStats ps = new Match.PlayerStats();
        ps.setPlayerId(playerId);
        ps.setGoals(goals);
        ps.setAssists(assists);
        ps.setOwnGoals(ownGoals);
        return ps;
    }

    private Match match(
            String id, String leagueId, String seasonId, LocalDateTime createdAt,
            int homeGoals, int awayGoals, Match.PlayerStats homePs, Match.PlayerStats awayPs
    ) {
        Match m = new Match();
        m.setId(id);
        m.setLeagueId(leagueId);
        m.setSeasonId(seasonId);
        m.setMatchweek(1);
        m.setCreatedAt(createdAt);
        m.setFinished(true);
        Match.MatchSide home = new Match.MatchSide();
        home.setGoals(homeGoals);
        home.setPlayers(List.of(homePs));
        Match.MatchSide away = new Match.MatchSide();
        away.setGoals(awayGoals);
        away.setPlayers(List.of(awayPs));
        m.setHomeSide(home);
        m.setAwaySide(away);
        return m;
    }
}
