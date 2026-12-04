package pl.backend.spodek.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.AccessDeniedException;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeaguePlayerAlias;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class LeaguePlayerAliasServiceTest {

    private static final String LEAGUE = "L1";

    @Mock
    private LeaguePlayerAliasRepository aliasRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private MongoTemplate mongoTemplate;

    private LeaguePlayerAliasService service;
    private AppUser owner;
    private League league;

    @BeforeEach
    void setUp() {
        service = new LeaguePlayerAliasService(aliasRepository, playerRepository, accessService, mongoTemplate);
        owner = new AppUser();
        owner.setId("owner");
        league = new League();
        league.setId(LEAGUE);
        when(accessService.assertCanViewLeague(any(AppUser.class), eq(LEAGUE))).thenReturn(league);
        when(accessService.canManageLeague(owner, league)).thenReturn(true);
        when(aliasRepository.findByLeagueId(LEAGUE)).thenReturn(List.of());
        when(aliasRepository.findByLeagueIdAndPlayerId(any(), any())).thenReturn(Optional.empty());
        when(playerRepository.findById("p1")).thenReturn(Optional.of(player("p1", "Kuba", null)));
        when(playerRepository.findAllById(any())).thenAnswer(inv -> {
            Iterable<String> ids = inv.getArgument(0);
            java.util.List<Player> res = new java.util.ArrayList<>();
            for (String id : ids) {
                if ("p2".equals(id)) res.add(player("p2", "Marek", null));
                if ("p3".equals(id)) res.add(player("p3", "Zenek", null));
            }
            return res;
        });
        stubLeaguePlayers(List.of("p1", "p2"), List.of("p3"));
    }

    @Test
    @DisplayName("setAlias: zapisuje alias ligowy (trim)")
    void setsAlias() {
        String effective = service.setAlias(owner, LEAGUE, "p1", "  Kubuś ");

        assertEquals("Kubuś", effective);
        ArgumentCaptor<LeaguePlayerAlias> cap = ArgumentCaptor.forClass(LeaguePlayerAlias.class);
        verify(aliasRepository).save(cap.capture());
        assertEquals(LEAGUE, cap.getValue().getLeagueId());
        assertEquals("p1", cap.getValue().getPlayerId());
        assertEquals("Kubuś", cap.getValue().getLeagueAlias());
    }

    @Test
    @DisplayName("setAlias: kolizja z globalnym aliasem innego gracza ligi (case-insensitive) -> AliasTakenException")
    void rejectsCollisionWithGlobalAliasInLeague() {
        assertThrows(AliasTakenException.class, () -> service.setAlias(owner, LEAGUE, "p1", "MAREK"));
        verify(aliasRepository, never()).save(any());
    }

    @Test
    @DisplayName("setAlias: kolizja z aliasem ligowym innego gracza -> AliasTakenException")
    void rejectsCollisionWithLeagueAlias() {
        when(aliasRepository.findByLeagueId(LEAGUE)).thenReturn(List.of(
                LeaguePlayerAlias.builder().leagueId(LEAGUE).playerId("p2").leagueAlias("Szef").build()));

        assertThrows(AliasTakenException.class, () -> service.setAlias(owner, LEAGUE, "p1", "szef"));
    }

    @Test
    @DisplayName("setAlias: alias globalny gracza nadpisany ligowym nie blokuje cudzej nazwy (efektywna nazwa)")
    void overriddenGlobalAliasIsFree() {
        when(aliasRepository.findByLeagueId(LEAGUE)).thenReturn(List.of(
                LeaguePlayerAlias.builder().leagueId(LEAGUE).playerId("p2").leagueAlias("Szef").build()));

        assertEquals("Marek", service.setAlias(owner, LEAGUE, "p1", "Marek"));
    }

    @Test
    @DisplayName("setAlias: ten sam alias w innej lidze jest dozwolony (grupa graczy innej ligi nie jest sprawdzana)")
    void sameAliasInDifferentLeagueAllowed() {
        League other = new League();
        other.setId("L2");
        when(accessService.assertCanViewLeague(any(AppUser.class), eq("L2"))).thenReturn(other);
        when(accessService.canManageLeague(owner, other)).thenReturn(true);
        when(aliasRepository.findByLeagueId("L2")).thenReturn(List.of());
        stubLeaguePlayersFor("L2", List.of("p1"), List.of("p3"));

        assertEquals("Marek", service.setAlias(owner, "L2", "p1", "Marek"));
    }

    @Test
    @DisplayName("setAlias: własny alias bez zmiany/ze zmianą wielkości liter nie koliduje sam ze sobą")
    void ownAliasNotCollision() {
        when(aliasRepository.findByLeagueId(LEAGUE)).thenReturn(List.of(
                LeaguePlayerAlias.builder().leagueId(LEAGUE).playerId("p1").leagueAlias("kuba2").build()));

        assertEquals("Kuba2", service.setAlias(owner, LEAGUE, "p1", "Kuba2"));
    }

    @Test
    @DisplayName("setAlias: pusty alias usuwa wpis i wraca do globalnego")
    void blankRemoves() {
        assertEquals("Kuba", service.setAlias(owner, LEAGUE, "p1", "  "));
        verify(aliasRepository).deleteByLeagueIdAndPlayerId(LEAGUE, "p1");
    }

    @Test
    @DisplayName("setAlias: > 40 znaków -> IllegalArgumentException")
    void tooLong() {
        assertThrows(IllegalArgumentException.class, () -> service.setAlias(owner, LEAGUE, "p1", "x".repeat(41)));
    }

    @Test
    @DisplayName("Uprawnienia: obcy użytkownik nie ustawi aliasu; sam gracz (właściciel konta) może")
    void permissions() {
        AppUser stranger = new AppUser();
        stranger.setId("stranger");
        assertThrows(AccessDeniedException.class, () -> service.setAlias(stranger, LEAGUE, "p1", "X"));

        Player mine = player("p1", "Kuba", "me");
        when(playerRepository.findById("p1")).thenReturn(Optional.of(mine));
        AppUser me = new AppUser();
        me.setId("me");
        assertEquals("Moje", service.setAlias(me, LEAGUE, "p1", "Moje"));
    }

    @Test
    @DisplayName("removeAlias: usuwa wpis ligowy")
    void removes() {
        service.removeAlias(owner, LEAGUE, "p1");
        verify(aliasRepository).deleteByLeagueIdAndPlayerId(LEAGUE, "p1");
    }

    @Test
    @DisplayName("applyTo: nie mutuje obiektów z cache, kopiuje tylko graczy z aliasem ligowym")
    void applyToDoesNotMutate() {
        Player p1 = player("p1", "Kuba", null);
        Player p2 = player("p2", "Marek", null);
        Map<String, Player> all = Map.of("p1", p1, "p2", p2);

        Map<String, Player> result = LeaguePlayerAliasService.applyTo(Map.of("p1", "Kubuś"), all);

        assertEquals("Kubuś", result.get("p1").getAlias());
        assertEquals("Kuba", p1.getAlias());
        assertSame(p2, result.get("p2"));
        assertSame(all, LeaguePlayerAliasService.applyTo(Map.of(), all));
    }

    @Test
    @DisplayName("preserveAlias: zapisuje stary alias w każdej lidze gracza, pomija ligi z istniejącym wpisem lub kolizją")
    void preserveAliasInAllLeagues() {
        when(mongoTemplate.findDistinct(any(Query.class), eq("leagueId"), eq(Match.class), eq(String.class)))
                .thenReturn(List.of("L1", "L2", "L3"));
        when(aliasRepository.findByLeagueIdAndPlayerId("L2", "gosc"))
                .thenReturn(Optional.of(LeaguePlayerAlias.builder().leagueAlias("Już").build()));
        when(aliasRepository.findByLeagueId("L3")).thenReturn(List.of(
                LeaguePlayerAlias.builder().leagueId("L3").playerId("p2").leagueAlias("tomek").build()));
        stubLeaguePlayersFor("L1", List.of("gosc"), List.of());
        stubLeaguePlayersFor("L3", List.of("gosc", "p2"), List.of());

        service.preserveAlias("gosc", "Tomek");

        ArgumentCaptor<LeaguePlayerAlias> cap = ArgumentCaptor.forClass(LeaguePlayerAlias.class);
        verify(aliasRepository, times(1)).save(cap.capture());
        assertEquals("L1", cap.getValue().getLeagueId());
        assertEquals("gosc", cap.getValue().getPlayerId());
        assertEquals("Tomek", cap.getValue().getLeagueAlias());
    }

    @Test
    @DisplayName("preserveAlias: pusty stary alias -> brak działań")
    void preserveBlank() {
        service.preserveAlias("gosc", " ");
        verifyNoInteractions(aliasRepository);
    }

    private void stubLeaguePlayers(List<String> home, List<String> away) {
        stubLeaguePlayersFor(LEAGUE, home, away);
    }

    private void stubLeaguePlayersFor(String leagueId, List<String> home, List<String> away) {
        when(mongoTemplate.findDistinct(argThatQueryFor(leagueId), eq("homeSide.players.playerId"), eq(Match.class), eq(String.class)))
                .thenReturn(home);
        when(mongoTemplate.findDistinct(argThatQueryFor(leagueId), eq("awaySide.players.playerId"), eq(Match.class), eq(String.class)))
                .thenReturn(away);
    }

    private static Query argThatQueryFor(String leagueId) {
        return argThat(q -> q != null && q.getQueryObject().toJson().contains("\"" + leagueId + "\""));
    }

    private Player player(String id, String alias, String userId) {
        Player p = new Player();
        p.setId(id);
        p.setAlias(alias);
        p.syncAliasNormalized();
        p.setUserId(userId);
        return p;
    }
}
