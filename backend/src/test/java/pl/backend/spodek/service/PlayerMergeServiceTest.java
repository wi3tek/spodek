package pl.backend.spodek.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.UpdateDefinition;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerClaimRequest;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.SupportThread;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerClaimRequestRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.service.PlayerMergeService.MergeDecision;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PlayerMergeServiceTest {

    private static final String USER = "u1";
    private static final LocalDateTime T1 = LocalDateTime.of(2026, 1, 10, 20, 0);
    private static final LocalDateTime T2 = LocalDateTime.of(2026, 2, 10, 20, 0);
    private static final LocalDateTime T3 = LocalDateTime.of(2026, 3, 10, 20, 0);

    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private MongoTemplate mongoTemplate;
    @Mock
    private RatingHistoryService ratingHistoryService;
    @Mock
    private PlayerLinkService playerLinkService;
    @Mock
    private AliasPolicyService aliasPolicyService;
    @Mock
    private LeaguePlayerAliasService leaguePlayerAliasService;
    @Mock
    private PlayerClaimRequestRepository claimRequestRepository;

    private PlayerMergeService service;

    @BeforeEach
    void setUp() {
        service = new PlayerMergeService(playerRepository, matchRepository, userRepository, mongoTemplate, ratingHistoryService,
                playerLinkService, aliasPolicyService, leaguePlayerAliasService, claimRequestRepository);
        when(userRepository.findById(USER)).thenReturn(Optional.of(AppUser.builder().id(USER).name("Ja").build()));
        when(aliasPolicyService.validateAlias(any())).thenAnswer(inv -> {
            String raw = inv.getArgument(0);
            return raw != null ? raw.trim() : null;
        });
        doAnswer(inv -> {
            Player p = inv.getArgument(1);
            String alias = inv.getArgument(2);
            p.setAlias(alias);
            p.syncAliasNormalized();
            return null;
        }).when(aliasPolicyService).changeGlobalAlias(any(), any(), any());
        when(playerLinkService.linkToUser(any(Player.class), any(), any())).thenAnswer(inv -> inv.getArgument(0));
    }

    // ---------- decide: 5 gałęzi drzewa ----------

    @Test
    @DisplayName("Gałąź 1: brak profilu B -> LINKED")
    void branch1NoExistingProfile() {
        Player a = guest("A", "Gosc");
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.empty());

        MergeDecision d = service.decide(a, USER, null);

        assertEquals(PlayerClaimRequest.RESOLUTION_LINKED, d.resolution());
        assertNull(d.playerBId());
        assertFalse(d.blocked());
        verifyNoInteractions(mongoTemplate, ratingHistoryService);
    }

    @Test
    @DisplayName("Gałąź 1: alias zajęty przez inne konto -> wymagany chosenAlias; wolny chosenAlias przechodzi")
    void branch1AliasCollisionRequiresChosenAlias() {
        Player a = guest("A", "Kuba");
        Player other = linked("X", "Kuba", "u9");
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.empty());
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("kuba")).thenReturn(List.of(other));
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("kuba2")).thenReturn(List.of());

        assertThrows(AliasTakenException.class, () -> service.decide(a, USER, null));
        assertEquals(PlayerClaimRequest.RESOLUTION_LINKED, service.decide(a, USER, " Kuba2 ").resolution());
        assertThrows(IllegalArgumentException.class, () -> service.decide(a, USER, "x".repeat(41)));
    }

    @Test
    @DisplayName("Alias zajęty przez cudzy AppUser.name -> AliasTakenException")
    void aliasCollidesWithForeignUserName() {
        Player a = guest("A", "Kuba");
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.empty());
        when(aliasPolicyService.isUserNameTaken("Kuba", USER)).thenReturn(true);

        assertThrows(AliasTakenException.class, () -> service.decide(a, USER, null));
    }

    @Test
    @DisplayName("Claim ze zmianą aliasu: stary alias zachowany w ligach gościa, AppUser.name nietknięty")
    void claimWithNewAliasPreservesLeagueAliasAndKeepsUserName() {
        Player a = guest("A", "Tomek");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));

        service.execute(PlayerClaimRequest.RESOLUTION_LINKED, "A", null, Map.of(), USER, "Tomek W");

        verify(leaguePlayerAliasService).preserveAlias("A", "Tomek");
        verify(playerLinkService).linkToUser(a, USER, "CLAIM");
        verify(aliasPolicyService).changeGlobalAlias(any(AppUser.class), eq(a), eq("Tomek W"));
        verify(aliasPolicyService, never()).syncUserName(any(String.class), any());
    }

    @Test
    @DisplayName("Claim z wolnym aliasem (bez zmiany): brak aliasów ligowych, AppUser.name nietknięty")
    void claimWithFreeAliasKeepsUserName() {
        Player a = guest("A", "Tomek");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));

        service.execute(PlayerClaimRequest.RESOLUTION_LINKED, "A", null, Map.of(), USER, null);

        verify(leaguePlayerAliasService, never()).preserveAlias(any(), any());
        verify(playerLinkService).linkToUser(a, USER, "CLAIM");
        verify(aliasPolicyService, never()).syncUserName(any(String.class), any());
    }

    @Test
    @DisplayName("Gałąź 2: B bez meczów -> B_DELETED_EMPTY; alias B nie blokuje (B zostanie usunięty)")
    void branch2EmptyExistingProfile() {
        Player a = guest("A", "Kuba");
        Player b = linked("B", "Kuba", USER);
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.of(b));
        when(matchRepository.countByPlayerInvolvement("B")).thenReturn(0L);
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("kuba")).thenReturn(List.of(b));

        MergeDecision d = service.decide(a, USER, null);

        assertEquals(PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY, d.resolution());
        assertEquals("B", d.playerBId());
        verify(matchRepository, never()).findByPlayerInvolvement(any());
    }

    @Test
    @DisplayName("Gałąź 3: B ma mecze, ligi rozłączne -> MERGED_DISJOINT bez przeliczania ELO")
    void branch3DisjointLeagues() {
        Player a = guest("A", "Gosc");
        Player b = linked("B", "Ja", USER);
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.of(b));
        when(matchRepository.countByPlayerInvolvement("B")).thenReturn(2L);
        when(matchRepository.findByPlayerInvolvement("A")).thenReturn(List.of(match("m1", "L1", T1, "A", "X")));
        when(matchRepository.findByPlayerInvolvement("B")).thenReturn(List.of(match("m2", "L2", T2, "B", "Y")));

        MergeDecision d = service.decide(a, USER, null);

        assertEquals(PlayerClaimRequest.RESOLUTION_MERGED_DISJOINT, d.resolution());
        assertEquals("B", d.playerBId());
        assertTrue(d.recalcFrom().isEmpty());
    }

    @Test
    @DisplayName("Gałąź 4: wspólna liga bez wspólnego meczu -> MERGED_RECALC z najwcześniejszym createdAt")
    void branch4SharedLeagueWithoutSharedMatch() {
        Player a = guest("A", "Gosc");
        Player b = linked("B", "Ja", USER);
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.of(b));
        when(matchRepository.countByPlayerInvolvement("B")).thenReturn(3L);
        when(matchRepository.findByPlayerInvolvement("A")).thenReturn(List.of(
                match("m1", "L1", T2, "A", "X"),
                match("m2", "L3", T1, "A", "X")));
        when(matchRepository.findByPlayerInvolvement("B")).thenReturn(List.of(
                match("m3", "L1", T1, "B", "Y"),
                match("m4", "L1", T3, "B", "Y"),
                match("m5", "L2", T1, "B", "Y")));

        MergeDecision d = service.decide(a, USER, null);

        assertEquals(PlayerClaimRequest.RESOLUTION_MERGED_RECALC, d.resolution());
        assertEquals(Map.of("L1", T1), d.recalcFrom());
    }

    @Test
    @DisplayName("Gałąź 5: wspólny mecz -> BLOCKED, żadnych zapisów")
    void branch5SharedMatchIsBlocked() {
        Player a = guest("A", "Gosc");
        Player b = linked("B", "Ja", USER);
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.of(b));
        when(matchRepository.countByPlayerInvolvement("B")).thenReturn(1L);
        when(matchRepository.findByPlayerInvolvement("A")).thenReturn(List.of(match("m1", "L1", T1, "A", "B")));
        when(matchRepository.findByPlayerInvolvement("B")).thenReturn(List.of(match("m1", "L1", T1, "A", "B")));

        MergeDecision d = service.decide(a, USER, null);

        assertTrue(d.blocked());
        assertNull(d.resolution());
        assertEquals("B", d.playerBId());
        verify(playerRepository, never()).save(any());
        verify(playerRepository, never()).delete(any());
        verifyNoInteractions(mongoTemplate, ratingHistoryService, playerLinkService);
    }

    @Test
    @DisplayName("Gałąź 5: wspólny mecz po tej samej stronie również blokuje")
    void branch5SharedMatchSameSideIsBlocked() {
        Player a = guest("A", "Gosc");
        Player b = linked("B", "Ja", USER);
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.of(b));
        when(matchRepository.countByPlayerInvolvement("B")).thenReturn(1L);
        when(matchRepository.findByPlayerInvolvement("A")).thenReturn(List.of(match("m1", "L1", T1, "A", "B", "X")));
        when(matchRepository.findByPlayerInvolvement("B")).thenReturn(List.of());

        assertTrue(service.decide(a, USER, null).blocked());
    }

    @Test
    @DisplayName("Konto już powiązane z tym profilem -> IllegalStateException")
    void decideRejectsAlreadyLinkedProfile() {
        Player a = guest("A", "Gosc");
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.of(linked("A", "Gosc", USER)));

        assertThrows(IllegalStateException.class, () -> service.decide(a, USER, null));
    }

    @Test
    @DisplayName("Zamiana profilu: decideSwap wymaga istniejącego B i sprawdza alias z pominięciem B")
    void swapDecision() {
        Player a = guest("A", "Kuba");
        Player b = linked("B", "Kuba", USER);
        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.of(b));
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("kuba")).thenReturn(List.of(b));

        MergeDecision d = service.decideSwap(a, USER, null);

        assertEquals(PlayerClaimRequest.RESOLUTION_SWAPPED, d.resolution());
        assertEquals("B", d.playerBId());

        when(playerRepository.findFirstByUserId(USER)).thenReturn(Optional.empty());
        assertThrows(IllegalStateException.class, () -> service.decideSwap(a, USER, null));
    }

    // ---------- execute ----------

    @Test
    @DisplayName("execute LINKED: podpina A do konta i stosuje chosenAlias")
    void executeLinked() {
        Player a = guest("A", "Kuba");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));

        service.execute(PlayerClaimRequest.RESOLUTION_LINKED, "A", null, Map.of(), USER, " Kuba2 ");

        assertEquals("Kuba2", a.getAlias());
        assertEquals("kuba2", a.getAliasNormalized());
        verify(aliasPolicyService).changeGlobalAlias(any(AppUser.class), eq(a), eq("Kuba2"));
        verify(playerLinkService).linkToUser(a, USER, "CLAIM");
        verify(playerLinkService).evictCaches();
        verifyNoInteractions(mongoTemplate, ratingHistoryService);
    }

    @Test
    @DisplayName("execute B_DELETED_EMPTY: kopiuje zdjęcie B do A, usuwa B przed podpięciem A")
    void executeEmptyProfileDeletedBeforeLink() {
        Player a = guest("A", "Kuba");
        Player b = linked("B", "Stary", USER);
        b.setImageUrl("img-b");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));
        when(playerRepository.findById("B")).thenReturn(Optional.of(b));

        service.execute(PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY, "A", "B", Map.of(), USER, null);

        assertEquals("img-b", a.getImageUrl());
        InOrder order = inOrder(playerRepository, playerLinkService);
        order.verify(playerRepository).delete(b);
        order.verify(playerLinkService).linkToUser(a, USER, "CLAIM");
        verifyNoInteractions(ratingHistoryService);
    }

    @Test
    @DisplayName("execute B_DELETED_EMPTY: zdjęcie A nie jest nadpisywane")
    void executeEmptyProfileKeepsExistingImage() {
        Player a = guest("A", "Kuba");
        a.setImageUrl("img-a");
        Player b = linked("B", "Stary", USER);
        b.setImageUrl("img-b");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));
        when(playerRepository.findById("B")).thenReturn(Optional.of(b));

        service.execute(PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY, "A", "B", Map.of(), USER, null);

        assertEquals("img-a", a.getImageUrl());
    }

    @Test
    @DisplayName("execute MERGED_DISJOINT: remap A->B we wszystkich kolekcjach, brak przeliczania ELO, A usunięty")
    void executeDisjointRemapsWithoutRecalc() {
        Player a = guest("A", "Gosc");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));
        when(playerRepository.findById("B")).thenReturn(Optional.of(linked("B", "Ja", USER)));

        service.execute(PlayerClaimRequest.RESOLUTION_MERGED_DISJOINT, "A", "B", Map.of(), USER, null);

        verifyRemap("A", "B");
        verify(ratingHistoryService, never()).recalculateHistoryFromMatch(any(), any());
        verify(playerRepository).delete(a);
        verify(playerLinkService, never()).linkToUser(any(), any(), any());
    }

    @Test
    @DisplayName("execute MERGED_RECALC: remap -> recalc z zapisanym createdAt -> usunięcie A")
    void executeRecalcOrder() {
        Player a = guest("A", "Gosc");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));
        when(playerRepository.findById("B")).thenReturn(Optional.of(linked("B", "Ja", USER)));

        service.execute(PlayerClaimRequest.RESOLUTION_MERGED_RECALC, "A", "B", Map.of("L1", T1), USER, null);

        InOrder order = inOrder(mongoTemplate, ratingHistoryService, playerRepository);
        order.verify(mongoTemplate, atLeastOnce()).updateMulti(any(Query.class), any(UpdateDefinition.class), eq(Match.class));
        order.verify(ratingHistoryService).recalculateHistoryFromMatch("L1", T1);
        order.verify(playerRepository).delete(a);
        verifyRemap("A", "B");
    }

    @Test
    @DisplayName("execute MERGED_RECALC: przeliczenie dla każdej wspólnej ligi")
    void executeRecalcForEachSharedLeague() {
        when(playerRepository.findById("A")).thenReturn(Optional.of(guest("A", "Gosc")));
        when(playerRepository.findById("B")).thenReturn(Optional.of(linked("B", "Ja", USER)));

        service.execute(PlayerClaimRequest.RESOLUTION_MERGED_RECALC, "A", "B", Map.of("L1", T1, "L2", T2), USER, null);

        verify(ratingHistoryService).recalculateHistoryFromMatch("L1", T1);
        verify(ratingHistoryService).recalculateHistoryFromMatch("L2", T2);
        verifyNoMoreInteractions(ratingHistoryService);
    }

    @Test
    @DisplayName("execute SWAPPED: B staje się gościem opiekowanym przez użytkownika, potem A przejmuje konto")
    void executeSwap() {
        Player a = guest("A", "Gosc");
        Player b = linked("B", "Ja", USER);
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));
        when(playerRepository.findById("B")).thenReturn(Optional.of(b));

        service.execute(PlayerClaimRequest.RESOLUTION_SWAPPED, "A", "B", Map.of(), USER, null);

        InOrder order = inOrder(playerLinkService);
        order.verify(playerLinkService).unlinkToGuest(b, USER);
        order.verify(playerLinkService).linkToUser(a, USER, "CLAIM");
        verifyNoInteractions(mongoTemplate, ratingHistoryService);
        verify(playerRepository, never()).delete(any());
    }

    @Test
    @DisplayName("Idempotencja: ponowny execute scalenia po usunięciu A nie rzuca i nie usuwa ponownie")
    void executeMergeIsIdempotentAfterCrash() {
        Player a = guest("A", "Gosc");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a), Optional.empty());
        when(playerRepository.findById("B")).thenReturn(Optional.of(linked("B", "Ja", USER)));

        service.execute(PlayerClaimRequest.RESOLUTION_MERGED_RECALC, "A", "B", Map.of("L1", T1), USER, null);
        assertDoesNotThrow(() ->
                service.execute(PlayerClaimRequest.RESOLUTION_MERGED_RECALC, "A", "B", Map.of("L1", T1), USER, null));

        verify(playerRepository, times(1)).delete(any());
        verify(ratingHistoryService, times(2)).recalculateHistoryFromMatch("L1", T1);
    }

    @Test
    @DisplayName("Idempotencja: LINKED dla już podpiętego A nie wywołuje linkToUser; SWAPPED po odpięciu B dokańcza link")
    void executeLinkAndSwapAreIdempotent() {
        Player linkedA = linked("A", "Gosc", USER);
        when(playerRepository.findById("A")).thenReturn(Optional.of(linkedA));
        service.execute(PlayerClaimRequest.RESOLUTION_LINKED, "A", null, Map.of(), USER, null);
        verify(playerLinkService, never()).linkToUser(any(), any(), any());

        Player a = guest("A2", "Gosc2");
        Player demotedB = guest("B", "Ja");
        when(playerRepository.findById("A2")).thenReturn(Optional.of(a));
        when(playerRepository.findById("B")).thenReturn(Optional.of(demotedB));
        service.execute(PlayerClaimRequest.RESOLUTION_SWAPPED, "A2", "B", Map.of(), USER, null);
        verify(playerLinkService, never()).unlinkToGuest(any(), any());
        verify(playerLinkService).linkToUser(a, USER, "CLAIM");
    }

    @Test
    @DisplayName("Nieznany wynik scalania -> IllegalArgumentException")
    void unknownResolution() {
        assertThrows(IllegalArgumentException.class,
                () -> service.execute("???", "A", "B", Map.of(), USER, null));
    }

    @Test
    @DisplayName("Podpięcie przez PlayerLinkService zwalnia slot opiekuna i zapisuje dane do cofnięcia")
    void linkFreesManagerSlotAndStoresUndoData() {
        PlayerLinkService realLink = new PlayerLinkService(playerRepository, matchRepository,
                mock(LeagueRepository.class), mock(CacheManager.class));
        PlayerMergeService real = new PlayerMergeService(playerRepository, matchRepository, userRepository, mongoTemplate, ratingHistoryService,
                realLink, aliasPolicyService, leaguePlayerAliasService, claimRequestRepository);
        Player a = guest("A", "Gosc");
        a.setManagedByUserId("manager");
        when(playerRepository.findById("A")).thenReturn(Optional.of(a));
        when(playerRepository.save(any(Player.class))).thenAnswer(inv -> inv.getArgument(0));

        real.execute(PlayerClaimRequest.RESOLUTION_LINKED, "A", null, Map.of(), USER, null);

        assertEquals(USER, a.getUserId());
        assertNull(a.getManagedByUserId());
        assertEquals("manager", a.getPreviousManagedByUserId());
        assertNotNull(a.getClaimedAt());
    }

    // ---------- helpers ----------

    private void verifyRemap(String from, String to) {
        ArgumentCaptor<Query> matchQueries = ArgumentCaptor.forClass(Query.class);
        ArgumentCaptor<UpdateDefinition> matchUpdates = ArgumentCaptor.forClass(UpdateDefinition.class);
        verify(mongoTemplate, times(2)).updateMulti(matchQueries.capture(), matchUpdates.capture(), eq(Match.class));
        String q0 = matchQueries.getAllValues().get(0).getQueryObject().toJson();
        String q1 = matchQueries.getAllValues().get(1).getQueryObject().toJson();
        assertTrue(q0.contains("homeSide.players.playerId") && q0.contains(from));
        assertTrue(q1.contains("awaySide.players.playerId") && q1.contains(from));
        matchUpdates.getAllValues().forEach(u -> assertTrue(u.getUpdateObject().toJson().contains(to)));

        assertSingleUpdate(PlayerRatingHistory.class, from, to);
        assertSingleUpdate(SupportThread.class, from, to);

        ArgumentCaptor<Query> weekQueries = ArgumentCaptor.forClass(Query.class);
        ArgumentCaptor<UpdateDefinition> weekUpdates = ArgumentCaptor.forClass(UpdateDefinition.class);
        verify(mongoTemplate, times(2)).updateMulti(weekQueries.capture(), weekUpdates.capture(), eq(Matchweek.class));
        assertTrue(weekUpdates.getAllValues().get(0).getUpdateObject().toJson().contains("$addToSet"));
        assertTrue(weekUpdates.getAllValues().get(1).getUpdateObject().toJson().contains("$pull"));

        ArgumentCaptor<Query> aliasQuery = ArgumentCaptor.forClass(Query.class);
        ArgumentCaptor<UpdateDefinition> aliasUpdate = ArgumentCaptor.forClass(UpdateDefinition.class);
        verify(mongoTemplate).updateMulti(aliasQuery.capture(), aliasUpdate.capture(), eq("league_player_aliases"));
        assertTrue(aliasQuery.getValue().getQueryObject().toJson().contains(from));
        assertTrue(aliasUpdate.getValue().getUpdateObject().toJson().contains(to));
    }

    private void assertSingleUpdate(Class<?> type, String from, String to) {
        ArgumentCaptor<Query> query = ArgumentCaptor.forClass(Query.class);
        ArgumentCaptor<UpdateDefinition> update = ArgumentCaptor.forClass(UpdateDefinition.class);
        verify(mongoTemplate).updateMulti(query.capture(), update.capture(), eq(type));
        assertTrue(query.getValue().getQueryObject().toJson().contains(from));
        assertTrue(update.getValue().getUpdateObject().toJson().contains(to));
    }

    private Player guest(String id, String alias) {
        Player p = new Player();
        p.setId(id);
        p.setAlias(alias);
        p.syncAliasNormalized();
        p.setManagedByUserId("manager");
        return p;
    }

    private Player linked(String id, String alias, String userId) {
        Player p = guest(id, alias);
        p.setManagedByUserId(null);
        p.setUserId(userId);
        return p;
    }

    private Match match(String id, String leagueId, LocalDateTime createdAt, String home, String away) {
        return match(id, leagueId, createdAt, home, away, null);
    }

    private Match match(String id, String leagueId, LocalDateTime createdAt, String home, String away, String homeSecond) {
        Match m = new Match();
        m.setId(id);
        m.setLeagueId(leagueId);
        m.setCreatedAt(createdAt);
        m.setHomeSide(side(home, homeSecond));
        m.setAwaySide(side(away, null));
        return m;
    }

    private Match.MatchSide side(String first, String second) {
        Match.MatchSide side = new Match.MatchSide();
        Match.PlayerStats p1 = new Match.PlayerStats();
        p1.setPlayerId(first);
        List<Match.PlayerStats> players = new java.util.ArrayList<>(List.of(p1));
        if (second != null) {
            Match.PlayerStats p2 = new Match.PlayerStats();
            p2.setPlayerId(second);
            players.add(p2);
        }
        side.setPlayers(players);
        return side;
    }
}