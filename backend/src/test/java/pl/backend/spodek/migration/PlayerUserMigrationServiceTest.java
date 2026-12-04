package pl.backend.spodek.migration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.backend.spodek.migration.PlayerUserMigrationService.Report;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PlayerUserMigrationServiceTest {

    private static final String VALID_USER = "64b7f0f2a1b2c3d4e5f60718";

    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private LeagueRepository leagueRepository;

    @InjectMocks
    private PlayerUserMigrationService service;

    @BeforeEach
    void defaults() {
        lenient().when(matchRepository.findByPlayerInvolvement(any())).thenReturn(List.of());
        lenient().when(matchRepository.countByPlayerInvolvement(any())).thenReturn(0L);
        lenient().when(userRepository.findById(any())).thenReturn(Optional.empty());
        lenient().when(userRepository.existsById(any())).thenReturn(false);
    }

    private Player player(String id, String alias, String userId, String createdBy, LocalDateTime createdAt) {
        Player p = new Player();
        p.setId(id);
        p.setAlias(alias);
        p.setName(alias);
        p.syncAliasNormalized();
        p.setUserId(userId);
        p.setCreatedBy(createdBy);
        p.setCreatedAt(createdAt);
        return p;
    }

    private Match matchInLeague(String leagueId) {
        Match m = new Match();
        m.setLeagueId(leagueId);
        return m;
    }

    @Test
    @DisplayName("K1: główny profil wg meczów > alias==name > createdAt > id; reszta -> gość zarządzany")
    void demotesExcessPlayersByCriteriaOrder() {
        LocalDateTime t = LocalDateTime.of(2026, 1, 1, 0, 0);
        Player manyMatches = player("a", "Zeta", "u1", "x", t.plusDays(5));
        Player nameMatch = player("b", "Jan", "u1", "x", t.plusDays(3));
        Player oldest = player("c", "Old", "u1", "x", t);
        when(playerRepository.findAll()).thenReturn(List.of(oldest, nameMatch, manyMatches));
        when(matchRepository.countByPlayerInvolvement("a")).thenReturn(7L);
        when(userRepository.findById("u1")).thenReturn(Optional.of(AppUser.builder().id("u1").name("Jan").build()));

        Report report = service.run(false);

        assertEquals("u1", manyMatches.getUserId());
        assertNull(nameMatch.getUserId());
        assertNull(oldest.getUserId());
        assertEquals("u1", nameMatch.getPreviousUserId());
        assertEquals("u1", nameMatch.getManagedByUserId());
        assertEquals("u1", oldest.getManagedByUserId());
        assertEquals(1, report.usersWithMultiplePlayers());
        assertEquals(2, report.demotedPlayers());
    }

    @Test
    @DisplayName("K1: przy remisie meczów wygrywa alias==name, potem createdAt, potem id")
    void tieBreakersAfterMatchCount() {
        LocalDateTime t = LocalDateTime.of(2026, 1, 1, 0, 0);
        Player byName = player("z", "Jan", "u1", "x", t.plusDays(9));
        Player older = player("y", "Other", "u1", "x", t);
        when(playerRepository.findAll()).thenReturn(List.of(older, byName));
        when(userRepository.findById("u1")).thenReturn(Optional.of(AppUser.builder().id("u1").name("jan").build()));
        service.run(false);
        assertEquals("u1", byName.getUserId());
        assertNull(older.getUserId());

        Player a = player("b2", "A", "u2", "x", t);
        Player b = player("a2", "B", "u2", "x", t);
        when(playerRepository.findAll()).thenReturn(List.of(a, b));
        service.run(false);
        assertEquals("u2", b.getUserId());
        assertNull(a.getUserId());
    }

    @Test
    @DisplayName("Idempotencja: drugi przebieg nic nie zmienia")
    void secondRunChangesNothing() {
        Player main = player("a", "Jan", "u1", VALID_USER, null);
        Player extra = player("b", "Janek", "u1", VALID_USER, null);
        Player guest = player("g", "Gość", null, VALID_USER, null);
        List<Player> all = new ArrayList<>(List.of(main, extra, guest));
        when(playerRepository.findAll()).thenReturn(all);
        when(userRepository.existsById(VALID_USER)).thenReturn(true);

        Report first = service.run(false);
        assertTrue(first.demotedPlayers() > 0 || first.backfilledManagers() > 0);

        clearInvocations(playerRepository);
        when(playerRepository.findAll()).thenReturn(all);
        Report second = service.run(false);

        assertEquals(0, second.usersWithMultiplePlayers());
        assertEquals(0, second.demotedPlayers());
        assertEquals(0, second.backfilledManagers());
        assertEquals(0, second.normalizedUserIds());
        verify(playerRepository, never()).save(any());
    }

    @Test
    @DisplayName("Dry-run nie wywołuje save, ale raportuje projektowane zmiany")
    void dryRunNeverSaves() {
        Player main = player("a", "Jan", "u1", "x", null);
        Player extra = player("b", "Janek", "u1", "x", null);
        Player empty = player("e", "Pusty", "", "x", null);
        when(playerRepository.findAll()).thenReturn(List.of(main, extra, empty));

        Report report = service.run(true);

        verify(playerRepository, never()).save(any());
        assertTrue(report.dryRun());
        assertEquals(1, report.demotedPlayers());
        assertEquals(1, report.normalizedUserIds());
    }

    @Test
    @DisplayName("K2a: createdBy wskazuje istniejącego usera")
    void backfillFromCreatedBy() {
        Player guest = player("g", "Gość", null, VALID_USER, null);
        when(playerRepository.findAll()).thenReturn(List.of(guest));
        when(userRepository.existsById(VALID_USER)).thenReturn(true);

        service.run(false);

        assertEquals(VALID_USER, guest.getManagedByUserId());
    }

    @Test
    @DisplayName("K2b: createdBy nieprawidłowe -> owner ligi z największą liczbą meczów gracza")
    void backfillFromLeagueOwner() {
        for (String createdBy : new String[]{"SYSTEM_MIGRATION", "system", null, "not-an-objectid"}) {
            Player guest = player("g", "Gość", null, createdBy, null);
            when(playerRepository.findAll()).thenReturn(List.of(guest));
            when(matchRepository.findByPlayerInvolvement("g")).thenReturn(
                    List.of(matchInLeague("l1"), matchInLeague("l2"), matchInLeague("l2")));
            when(leagueRepository.findById("l2")).thenReturn(Optional.of(League.builder().id("l2").ownerId("owner2").build()));

            service.run(false);

            assertEquals("owner2", guest.getManagedByUserId());
        }
    }

    @Test
    @DisplayName("K2c: brak meczów i createdBy -> null bez wyjątku, gość w raporcie")
    void backfillUnresolvedStaysNull() {
        Player guest = player("g", "Gość", null, "SYSTEM_MIGRATION", null);
        when(playerRepository.findAll()).thenReturn(List.of(guest));

        Report report = assertDoesNotThrow(() -> service.run(false));

        assertNull(guest.getManagedByUserId());
        assertEquals(List.of("g"), report.guestsWithoutManager());
        verify(playerRepository, never()).save(any());
    }

    @Test
    @DisplayName("K0: userId=='' znormalizowane, brakujący aliasNormalized uzupełniony")
    void normalizesBadDocuments() {
        Player emptyUser = player("a", "Jan", "", VALID_USER, null);
        Player noNormalized = player("b", "  Kasia ", "u2", "x", null);
        noNormalized.setAliasNormalized(null);
        when(playerRepository.findAll()).thenReturn(List.of(emptyUser, noNormalized));

        Report report = service.run(false);

        assertNull(emptyUser.getUserId());
        assertEquals("kasia", noNormalized.getAliasNormalized());
        assertEquals(1, report.normalizedUserIds());
        assertEquals(1, report.normalizedAliases());
    }

    @Test
    @DisplayName("K3: duplikaty aliasu wśród podpiętych -> indexesSafe=false, bez wyjątku")
    void duplicateAliasesAmongLinkedBlockIndexStep() {
        Player a = player("a", "Jan", "u1", "x", null);
        Player b = player("b", "jan", "u2", "x", null);
        when(playerRepository.findAll()).thenReturn(List.of(a, b));

        Report report = assertDoesNotThrow(() -> service.run(false));

        assertEquals(1, report.duplicateAliasGroups());
        assertFalse(report.indexesSafe());
    }

    @Test
    @DisplayName("K3: duplikaty aliasu gości nie blokują indeksów")
    void guestDuplicatesAreAllowed() {
        Player a = player("a", "Jan", null, VALID_USER, null);
        Player b = player("b", "Jan", null, VALID_USER, null);
        a.setManagedByUserId("m");
        b.setManagedByUserId("m");
        when(playerRepository.findAll()).thenReturn(List.of(a, b));

        assertTrue(service.run(false).indexesSafe());
    }
}
