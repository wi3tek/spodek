package pl.backend.spodek.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.mapper.MatchMapper;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeagueMatchFormat;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MatchServiceTest {

    @Mock
    private MatchRepository matchRepository;
    @Mock
    private LeagueRepository leagueRepository;
    @Mock
    private SeasonRepository seasonRepository;
    @Mock
    private AdminService adminService;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private RatingHistoryService ratingHistoryService;
    @Mock
    private SeasonService seasonService;
    @Mock
    private LiveEventPublisher liveEventPublisher;
    @Mock
    private MatchMapper matchMapper;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private LeagueTeamAliasService leagueTeamAliasService;
    @Mock
    private NotificationService notificationService;
    @Mock
    private MatchweekRepository matchweekRepository;
    @Spy
    private LimitsProperties limitsProperties = new LimitsProperties();
    @Mock
    private CupBracketService cupBracketService;

    @InjectMocks
    private MatchService matchService;

    @ParameterizedTest(name = "Nieprawidłowa struktura meczu: seasonId={0}, matchweek={1}")
    @CsvSource({
            "'', 1",
            "'   ', 1",
            "s1, 0",
            "s1, 1000"
    })
    void shouldRejectInvalidMatchStructure(String seasonId, int matchweek) {
        Match m = buildMatch("m1", seasonId, matchweek, true, 1, 0, "p1", "p2");
        assertThrows(IllegalArgumentException.class, () -> matchService.createMatch(m));
    }

    @Test
    @DisplayName("createMatch blokuje gracza występującego już w innym trwającym meczu")
    void shouldRejectPlayerAlreadyInActiveMatch() {
        Match incoming = buildMatch(null, "s1", 1, false, 0, 0, "p1", "p2");
        Match active = buildMatch("m-active", "s1", 1, false, 1, 1, "p1", "p3");

        Player p1 = player("p1", "Tomek", "u1");
        when(seasonService.getLeagueIdBySeason("s1")).thenReturn("l1");
        when(seasonRepository.findById("s1")).thenReturn(Optional.of(seasonWithFormat(LeagueMatchFormat.ONE_VS_ONE)));
        when(matchRepository.findBySeasonIdAndFinished("s1", false)).thenReturn(List.of(active));
        when(playerRepository.findById("p1")).thenReturn(Optional.of(p1));

        assertThrows(IllegalArgumentException.class, () -> matchService.createMatch(incoming));
        verify(matchRepository, never()).save(any());
    }

    @Test
    @DisplayName("createMatch blokuje tego samego gracza po obu stronach")
    void shouldRejectSamePlayerOnBothSides() {
        Match incoming = buildMatch(null, "s1", 1, true, 2, 1, "p1", "p1");
        when(seasonService.getLeagueIdBySeason("s1")).thenReturn("l1");
        when(seasonRepository.findById("s1")).thenReturn(Optional.of(seasonWithFormat(LeagueMatchFormat.ONE_VS_ONE)));

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> matchService.createMatch(incoming));
        assertTrue(ex.getMessage().contains("więcej niż raz"));
        verify(matchRepository, never()).save(any());
    }

    @Test
    @DisplayName("createMatch nie wymaga już jednego gracza per user w lidze")
    void shouldAllowTwoPlayersOfSameUser() {
        Match incoming = buildMatch(null, "s1", 1, false, 0, 0, "p1", "p2");
        when(seasonService.getLeagueIdBySeason("s1")).thenReturn("l1");
        when(seasonRepository.findById("s1")).thenReturn(Optional.of(seasonWithFormat(LeagueMatchFormat.ONE_VS_ONE)));
        when(leagueRepository.findById("l1")).thenReturn(Optional.of(leagueWithFormat(LeagueMatchFormat.ONE_VS_ONE)));
        when(matchRepository.findBySeasonIdAndFinished("s1", false)).thenReturn(List.of());
        when(matchRepository.save(any(Match.class))).thenAnswer(inv -> inv.getArgument(0));

        assertDoesNotThrow(() -> matchService.createMatch(incoming));
        verify(matchRepository).save(incoming);
    }

    @Test
    @DisplayName("createMatch respektuje wymaganą liczbę graczy na stronę dla formatu 2v2")
    void shouldEnforceMaxPlayersPerSide() {
        Match incoming = buildMatch(null, "s1", 1, false, 0, 0, "p1", "p2");
        incoming.getHomeSide().setPlayers(List.of(ps("a"), ps("b"), ps("c")));
        League league = leagueWithFormat(LeagueMatchFormat.TWO_VS_TWO);

        when(seasonService.getLeagueIdBySeason("s1")).thenReturn("l1");
        when(seasonRepository.findById("s1")).thenReturn(Optional.of(seasonWithFormat(LeagueMatchFormat.TWO_VS_TWO)));
        when(leagueRepository.findById("l1")).thenReturn(Optional.of(league));

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> matchService.createMatch(incoming));
        assertTrue(ex.getMessage().contains("2"));

        incoming.getHomeSide().setPlayers(List.of(ps("a"), ps("b")));
        incoming.getAwaySide().setPlayers(List.of(ps("c"), ps("d")));
        when(matchRepository.findBySeasonIdAndFinished("s1", false)).thenReturn(List.of());
        when(matchRepository.save(any(Match.class))).thenAnswer(inv -> inv.getArgument(0));
        assertDoesNotThrow(() -> matchService.createMatch(incoming));
    }

    @Test
    @DisplayName("createMatch dla zakończonego meczu nalicza ELO i wysyła powiadomienia o kamieniu milowym i hattricku")
    void shouldTriggerRatingAndLeagueMilestoneNotifications() {
        Match incoming = buildMatch(null, "s1", 1, true, 3, 0, "p1", "p2");
        incoming.getHomeSide().getPlayers().getFirst().setGoals(3);

        Player p1 = player("p1", "Tomek", "u1");
        Player p2 = player("p2", "Marek", "u2");

        League league = new League();
        league.setId("l1");
        league.setName("Ekstraklasa");
        league.setMatchFormat(LeagueMatchFormat.ONE_VS_ONE.name());

        Match priorMatchWith7Goals = buildMatch("m-prev", "s1", 1, true, 7, 1, "p1", "p2");
        priorMatchWith7Goals.getHomeSide().getPlayers().getFirst().setGoals(7);

//        when(matchRepository.findBySeasonIdAndFinished("s1", false)).thenReturn(List.of());
        when(seasonService.getLeagueIdBySeason("s1")).thenReturn("l1");
        when(seasonRepository.findById("s1")).thenReturn(Optional.of(seasonWithFormat(LeagueMatchFormat.ONE_VS_ONE)));
        when(playerRepository.findAllById(anyList())).thenReturn(List.of(p1, p2));
        when(matchRepository.save(any(Match.class))).thenAnswer(inv -> {
            Match saved = inv.getArgument(0);
            saved.setId("m-new");
            return saved;
        });
        when(leagueRepository.findById("l1")).thenReturn(Optional.of(league));
        when(matchRepository.findByLeagueIdAndFinished("l1", true))
                .thenReturn(List.of(priorMatchWith7Goals, incoming));

        Match saved = matchService.createMatch(incoming);

        assertEquals("m-new", saved.getId());
        verify(ratingHistoryService).applyMatchRating(saved);
        verify(notificationService).createAndPush(
                eq("u1"),
                eq(AppNotification.TYPE_MILESTONE),
                contains("Ekstraklasa"),
                contains("10. gol"),
                eq("l1"),
                eq("s1"),
                eq("/season/s1")
        );
        verify(notificationService).createAndPush(
                eq("u1"),
                eq(AppNotification.TYPE_MILESTONE),
                contains("Ekstraklasa"),
                contains("hattrick"),
                eq("l1"),
                eq("s1"),
                eq("/season/s1")
        );
        verify(notificationService, atLeastOnce()).createAndPush(
                eq("u2"),
                eq(AppNotification.TYPE_MILESTONE),
                any(),
                argThat(msg -> msg.contains("10. gol")),
                eq("l1"),
                eq("s1"),
                eq("/season/s1")
        );
    }

    @Test
    @DisplayName("updateMatch odmawia edycji zakończonego meczu")
    void shouldRejectUpdatingFinishedMatch() {
        Match existing = buildMatch("m1", "s1", 1, true, 2, 1, "p1", "p2");
        existing.setLeagueId("l1");
        Match updatePayload = buildMatch("m1", "s1", 1, true, 3, 1, "p1", "p2");

        when(seasonRepository.findById("s1")).thenReturn(Optional.of(seasonWithFormat(LeagueMatchFormat.ONE_VS_ONE)));
        when(leagueRepository.findById("l1")).thenReturn(Optional.of(leagueWithFormat(LeagueMatchFormat.ONE_VS_ONE)));
        when(matchRepository.findById("m1")).thenReturn(Optional.of(existing));

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> matchService.updateMatch("m1", updatePayload));
        assertTrue(ex.getMessage().contains("zakończonego meczu"));
    }

    @Test
    @DisplayName("deleteMatch czyści pustą kolejkę i przelicza ELO dla zakończonego meczu")
    void shouldCleanupEmptyMatchweekAndRecalculateOnDelete() {
        LocalDateTime createdAt = LocalDateTime.of(2026, 12, 1, 20, 0);
        Match existing = buildMatch("m1", "s1", 2, true, 2, 1, "p1", "p2");
        existing.setLeagueId("l1");
        existing.setCreatedAt(createdAt);

        Matchweek emptyWeek = new Matchweek();
        emptyWeek.setId("mw2");
        emptyWeek.setSeasonId("s1");
        emptyWeek.setMatchweek(2);
        emptyWeek.setPresentPlayerIds(List.of());

        when(matchRepository.findById("m1")).thenReturn(Optional.of(existing));
        when(matchRepository.findBySeasonIdAndMatchweek("s1", 2)).thenReturn(List.of());
        when(matchweekRepository.findBySeasonIdAndMatchweek("s1", 2)).thenReturn(Optional.of(emptyWeek));

        matchService.deleteMatch("m1");

        verify(matchRepository).delete(existing);
        verify(matchweekRepository).delete(emptyWeek);
        verify(ratingHistoryService).recalculateHistoryFromMatch("l1", createdAt);
        verify(liveEventPublisher).publishEvent("s1", "l1");
    }

    private League leagueWithFormat(LeagueMatchFormat format) {
        League league = new League();
        league.setId("l1");
        league.setMatchFormat(format.name());
        return league;
    }

    private Season seasonWithFormat(LeagueMatchFormat format) {
        Season season = new Season();
        season.setId("s1");
        season.setLeagueId("l1");
        season.setMatchFormat(format.name());
        return season;
    }

    private Match.PlayerStats ps(String playerId) {
        Match.PlayerStats s = new Match.PlayerStats();
        s.setPlayerId(playerId);
        return s;
    }

    private Player player(String id, String alias, String userId) {
        Player p = new Player();
        p.setId(id);
        p.setAlias(alias);
        p.setUserId(userId);
        return p;
    }

    private Match buildMatch(
            String id, String seasonId, int matchweek, boolean finished,
            int homeGoals, int awayGoals, String homePlayerId, String awayPlayerId
    ) {
        Match m = new Match();
        m.setId(id);
        m.setSeasonId(seasonId);
        m.setLeagueId("l1");
        m.setMatchweek(matchweek);
        m.setFinished(finished);

        Match.PlayerStats hp = new Match.PlayerStats();
        hp.setPlayerId(homePlayerId);
        hp.setGoals(homeGoals);

        Match.PlayerStats ap = new Match.PlayerStats();
        ap.setPlayerId(awayPlayerId);
        ap.setGoals(awayGoals);

        Match.MatchSide home = new Match.MatchSide();
        home.setTeamId("t1");
        home.setGoals(homeGoals);
        home.setPlayers(List.of(hp));

        Match.MatchSide away = new Match.MatchSide();
        away.setTeamId("t2");
        away.setGoals(awayGoals);
        away.setPlayers(List.of(ap));

        m.setHomeSide(home);
        m.setAwaySide(away);
        return m;
    }
}