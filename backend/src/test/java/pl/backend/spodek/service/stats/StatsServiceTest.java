package pl.backend.spodek.service.stats;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.backend.spodek.dto.StatsDto;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.AdminService;
import pl.backend.spodek.service.LeagueTeamAliasService;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StatsServiceTest {

    @Mock
    private MatchRepository matchRepository;
    @Mock
    private AdminService adminService;
    @Mock
    private PlayerRatingHistoryRepository ratingHistoryRepository;
    @Mock
    private FunFactFactory funFactFactory;
    @Mock
    private LeagueTeamAliasService leagueTeamAliasService;
    @Mock
    private LeagueRepository leagueRepository;
    @Mock
    private SeasonRepository seasonRepository;
    @Mock
    private LeagueAccessService accessService;

    @InjectMocks
    private StatsService statsService;

    @Test
    @DisplayName("generatePlayerProfileStats rzuca NoSuchElementException dla nieistniejącego gracza")
    void shouldThrowWhenPlayerDoesNotExist() {
        when(adminService.getPlayersMapForLeague(org.mockito.ArgumentMatchers.any())).thenReturn(Map.of());
        assertThrows(NoSuchElementException.class, () -> statsService.generatePlayerProfileStats("l1", "missing"));
    }

    @Test
    @DisplayName("generatePlayerProfileStats poprawnie wylicza daty zdarzeń, hattricki oraz serie bieżące i rekordowe")
    void shouldComputePlayerProfileDatesAndStreaks() {
        Player p1 = new Player();
        p1.setId("p1");
        p1.setAlias("Tomek");

        LocalDateTime t1 = LocalDateTime.of(2026, 12, 1, 17, 0);
        LocalDateTime t2 = LocalDateTime.of(2026, 12, 1, 18, 0);
        LocalDateTime t3 = LocalDateTime.of(2026, 12, 1, 19, 0);
        LocalDateTime t4 = LocalDateTime.of(2026, 12, 1, 20, 0);

        Match m1 = finishedMatch("m1", t1, 4, 0, stats("p1", 3, 1, 0), stats("p2", 0, 0, 0));
        Match m2 = finishedMatch("m2", t2, 2, 0, stats("p1", 2, 0, 0), stats("p2", 0, 0, 0));
        Match m3 = finishedMatch("m3", t3, 0, 0, stats("p1", 0, 0, 0), stats("p2", 0, 0, 0));
        Match m4 = finishedMatch("m4", t4, 1, 2, stats("p1", 1, 0, 1), stats("p2", 2, 0, 0));

        PlayerRatingHistory elo = PlayerRatingHistory.builder()
                .playerId("p1").leagueId("l1").ratingAfter(BigDecimal.valueOf(1042)).build();

        when(adminService.getPlayersMapForLeague(org.mockito.ArgumentMatchers.any())).thenReturn(Map.of("p1", p1));
        when(matchRepository.findByLeagueIdAndFinished("l1", true)).thenReturn(List.of(m4, m1, m3, m2));
        when(ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc("l1")).thenReturn(List.of(elo));

        StatsDto.PlayerProfileStatsResponse res = statsService.generatePlayerProfileStats("l1", "p1");

        assertEquals(4, res.matchesPlayed());
        assertEquals(2, res.wins());
        assertEquals(1, res.draws());
        assertEquals(1, res.losses());
        assertEquals(6, res.goals());
        assertEquals(1, res.ownGoals());
        assertEquals(1, res.assists());
        assertEquals(1, res.hattricks());
        assertEquals(BigDecimal.valueOf(1042), res.currentElo());

        assertEquals(t4, res.lastMatchAt());
        assertEquals(t2, res.lastWinAt());
        assertEquals(t3, res.lastDrawAt());
        assertEquals(t4, res.lastLossAt());
        assertEquals(t4, res.lastGoalAt());
        assertEquals(t1, res.lastAssistAt());
        assertEquals(t1, res.lastHattrickAt());

        assertEquals(0, res.winStreak().current());
        assertEquals(2, res.winStreak().best());
        assertEquals(0, res.unbeatenStreak().current());
        assertEquals(3, res.unbeatenStreak().best());
        assertEquals(0, res.cleanSheetStreak().current());
        assertEquals(3, res.cleanSheetStreak().best());
        assertEquals(1, res.scoringStreak().current());
        assertEquals(2, res.scoringStreak().best());
        assertEquals(0, res.braceStreak().current());
        assertEquals(2, res.braceStreak().best());
        assertEquals(1, res.lossStreak().current());
    }

    @ParameterizedTest(name = "Scope={0} filtruje właściwe mecze i zachowuje aktywnych graczy sezonu")
    @CsvSource({
            "SEASON, 1",
            "ALL_TIME, 2"
    })
    void shouldUseCorrectMatchListByScope(String scope, int expectedMatchesInTopScorers) {
        Player p1 = new Player();
        p1.setId("p1");
        p1.setAlias("Tomek");
        Player p2 = new Player();
        p2.setId("p2");
        p2.setAlias("Marek");

        Match seasonMatch = finishedMatch("m1", LocalDateTime.of(2026, 12, 2, 10, 0),
                2, 1, stats("p1", 2, 0, 0), stats("p2", 1, 0, 0));
        Match oldSeasonMatch = finishedMatch("m0", LocalDateTime.of(2026, 11, 1, 10, 0),
                3, 0, stats("p1", 3, 0, 0), stats("p2", 0, 0, 0));

        when(adminService.getPlayersMapForLeague(org.mockito.ArgumentMatchers.any())).thenReturn(Map.of("p1", p1, "p2", p2));
        when(adminService.getTeamsMap()).thenReturn(Map.of());
        when(leagueTeamAliasService.getAliasMap("l1")).thenReturn(Map.of());
        when(matchRepository.findByLeagueIdAndFinished("l1", true)).thenReturn(List.of(seasonMatch, oldSeasonMatch));
        when(matchRepository.findBySeasonIdAndFinished("s1", true)).thenReturn(List.of(seasonMatch));
        when(ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc("l1")).thenReturn(List.of());
        when(funFactFactory.generateFunFacts(any())).thenReturn(List.of());

        StatsDto.Response response = statsService.generateFullStats("l1", "s1", scope);

        int expectedGoals = expectedMatchesInTopScorers == 1 ? 2 : 5;
        assertEquals(expectedGoals, response.leaderboards().topScorers().getFirst().value());
    }

    @Test
    @DisplayName("generatePlayerProfileStats oddziela statystyki i serie tej ligi od globalnych")
    void shouldSeparateLeagueAndGlobalStatsAndStreaks() {
        Player p1 = new Player();
        p1.setId("p1");
        p1.setAlias("Tomek");

        pl.backend.spodek.model.League pub1 = pl.backend.spodek.model.League.builder().id("l1").visibility("PUBLIC").build();
        pl.backend.spodek.model.League pub2 = pl.backend.spodek.model.League.builder().id("l2").visibility("PUBLIC").build();
        pl.backend.spodek.model.League priv3 = pl.backend.spodek.model.League.builder().id("l3").visibility("PRIVATE").build();

        Match mL1 = finishedMatch("m1", LocalDateTime.of(2026, 12, 1, 18, 0),
                2, 0, stats("p1", 2, 1, 0), stats("p2", 0, 0, 0));
        Match mL2 = finishedMatch("m2", LocalDateTime.of(2026, 12, 2, 18, 0),
                3, 1, stats("p1", 1, 0, 0), stats("p2", 1, 0, 0));
        mL2.setLeagueId("l2");
        Match mL3Hidden = finishedMatch("m3", LocalDateTime.of(2026, 12, 3, 18, 0),
                5, 0, stats("p1", 4, 0, 0), stats("p2", 0, 0, 0));
        mL3Hidden.setLeagueId("l3");

        when(adminService.getPlayersMapForLeague(org.mockito.ArgumentMatchers.any())).thenReturn(Map.of("p1", p1));
        when(matchRepository.findByLeagueIdAndFinished("l1", true)).thenReturn(List.of(mL1));
        when(ratingHistoryRepository.findByLeagueIdOrderByCreatedAtAsc("l1")).thenReturn(List.of());
        when(leagueRepository.findAll()).thenReturn(List.of(pub1, pub2, priv3));
        when(matchRepository.findByPlayerInvolvement("p1")).thenReturn(List.of(mL1, mL2, mL3Hidden));

        StatsDto.PlayerProfileStatsResponse res = statsService.generatePlayerProfileStats("l1", "p1");

        assertEquals(1, res.matchesPlayed());
        assertEquals(2, res.goals());
        assertEquals(1, res.winStreak().best());

        assertNotNull(res.global());
        assertEquals(2, res.global().matchesPlayed());
        assertEquals(3, res.global().goals());
        assertEquals(2, res.global().winStreak().best());
    }

    private Match.PlayerStats stats(String playerId, int goals, int assists, int ownGoals) {
        Match.PlayerStats ps = new Match.PlayerStats();
        ps.setPlayerId(playerId);
        ps.setGoals(goals);
        ps.setAssists(assists);
        ps.setOwnGoals(ownGoals);
        return ps;
    }

    private Match finishedMatch(
            String id, LocalDateTime createdAt, int homeGoals, int awayGoals,
            Match.PlayerStats homePs, Match.PlayerStats awayPs
    ) {
        Match m = new Match();
        m.setId(id);
        m.setLeagueId("l1");
        m.setSeasonId("s1");
        m.setCreatedAt(createdAt);
        m.setFinished(true);
        Match.MatchSide home = new Match.MatchSide();
        home.setTeamId("t1");
        home.setGoals(homeGoals);
        home.setPlayers(List.of(homePs));
        Match.MatchSide away = new Match.MatchSide();
        away.setTeamId("t2");
        away.setGoals(awayGoals);
        away.setPlayers(List.of(awayPs));
        m.setHomeSide(home);
        m.setAwaySide(away);
        return m;
    }
}
