package pl.backend.spodek.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.cache.CacheManager;
import org.springframework.security.access.AccessDeniedException;
import pl.backend.spodek.dto.ClaimDtos.ClaimResponse;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerClaimRequest;
import pl.backend.spodek.repository.FriendshipRepository;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerClaimRequestRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.PlayerMergeService.MergeDecision;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PlayerClaimServiceTest {

    private static final String MANAGER = "mgr";
    private static final String CLAIMANT = "usr";

    @Mock
    private PlayerClaimRequestRepository claimRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private FriendshipRepository friendshipRepository;
    @Mock
    private LeaguePlayerAliasRepository leaguePlayerAliasRepository;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private PlayerMergeService mergeService;
    @Mock
    private PlayerLinkService playerLinkService;
    @Mock
    private GuestManagementService guestManagementService;
    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private PlayerClaimService service;

    private AppUser manager;
    private AppUser claimant;
    private Player guest;

    @BeforeEach
    void setUp() {
        manager = AppUser.builder().id(MANAGER).name("Opiekun").build();
        claimant = AppUser.builder().id(CLAIMANT).name("Znajomy").role(AppUser.ROLE_USER).onboardingCompleted(true).build();
        guest = guest("A", MANAGER);

        when(playerRepository.findById("A")).thenAnswer(inv -> Optional.of(guest));
        when(userRepository.findById(MANAGER)).thenReturn(Optional.of(manager));
        when(userRepository.findById(CLAIMANT)).thenReturn(Optional.of(claimant));
        when(claimRepository.save(any(PlayerClaimRequest.class))).thenAnswer(inv -> {
            PlayerClaimRequest r = inv.getArgument(0);
            if (r.getId() == null) {
                r.setId("req1");
            }
            return r;
        });
    }

    // ---------- PUSH / PULL ----------

    @Test
    @DisplayName("PUSH: opiekun + znajomy ACCEPTED -> PENDING na 7 dni i powiadomienie dla przejmującego")
    void pushCreatesPendingRequest() {
        as(manager);
        friends(MANAGER, CLAIMANT, true);

        ClaimResponse r = service.requestPush("A", CLAIMANT, " Kuba ");

        ArgumentCaptor<PlayerClaimRequest> captor = ArgumentCaptor.forClass(PlayerClaimRequest.class);
        verify(claimRepository).save(captor.capture());
        PlayerClaimRequest saved = captor.getValue();
        assertEquals(PlayerClaimRequest.DIRECTION_PUSH, saved.getDirection());
        assertEquals(PlayerClaimRequest.STATUS_PENDING, saved.getStatus());
        assertEquals(MANAGER, saved.getManagerUserId());
        assertEquals(CLAIMANT, saved.getClaimantUserId());
        assertEquals("Kuba", saved.getChosenAlias());
        assertTrue(saved.getExpiresAt().isAfter(LocalDateTime.now().plusDays(6)));
        assertTrue(saved.getExpiresAt().isBefore(LocalDateTime.now().plusDays(8)));
        assertEquals("req1", r.id());
        verify(notificationService).createAndPush(eq(CLAIMANT), eq(AppNotification.TYPE_PLAYER_CLAIM_REQUEST),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("PUSH: tylko managedByUserId może wysłać; obcy dostaje odmowę")
    void pushOnlyByManager() {
        as(claimant);
        friends(CLAIMANT, "other", true);

        assertThrows(AccessDeniedException.class, () -> service.requestPush("A", "other", null));
        verify(claimRepository, never()).save(any());
    }

    @Test
    @DisplayName("PUSH: bez znajomości ACCEPTED -> odmowa; zaproszenie siebie -> 400")
    void pushRequiresFriendship() {
        as(manager);
        friends(MANAGER, CLAIMANT, false);

        assertThrows(AccessDeniedException.class, () -> service.requestPush("A", CLAIMANT, null));
        assertThrows(IllegalArgumentException.class, () -> service.requestPush("A", MANAGER, null));
        verify(claimRepository, never()).save(any());
    }

    @Test
    @DisplayName("PUSH: gość z kontem nie może być przejęty ponownie")
    void pushRejectsLinkedPlayer() {
        as(manager);
        guest.setUserId("someone");

        assertThrows(IllegalStateException.class, () -> service.requestPush("A", CLAIMANT, null));
    }

    @Test
    @DisplayName("Duplikat PENDING (ten sam gracz + claimant) jest odrzucony; wygasły duplikat nie blokuje")
    void duplicatePendingRejected() {
        as(manager);
        friends(MANAGER, CLAIMANT, true);
        PlayerClaimRequest live = request("old", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 3);
        when(claimRepository.findByPlayerIdAndClaimantUserIdAndStatus("A", CLAIMANT, PlayerClaimRequest.STATUS_PENDING))
                .thenReturn(List.of(live));

        assertThrows(IllegalStateException.class, () -> service.requestPush("A", CLAIMANT, null));

        PlayerClaimRequest stale = request("old", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, -1);
        when(claimRepository.findByPlayerIdAndClaimantUserIdAndStatus("A", CLAIMANT, PlayerClaimRequest.STATUS_PENDING))
                .thenReturn(List.of(stale));

        assertDoesNotThrow(() -> service.requestPush("A", CLAIMANT, null));
        assertEquals(PlayerClaimRequest.STATUS_EXPIRED, stale.getStatus());
    }

    @Test
    @DisplayName("PULL: znajomy opiekuna tworzy prośbę, powiadomienie dla opiekuna")
    void pullCreatesPendingRequest() {
        as(claimant);
        friends(CLAIMANT, MANAGER, true);

        service.requestPull("A", null);

        ArgumentCaptor<PlayerClaimRequest> captor = ArgumentCaptor.forClass(PlayerClaimRequest.class);
        verify(claimRepository).save(captor.capture());
        assertEquals(PlayerClaimRequest.DIRECTION_PULL, captor.getValue().getDirection());
        assertEquals(MANAGER, captor.getValue().getManagerUserId());
        assertEquals(CLAIMANT, captor.getValue().getClaimantUserId());
        verify(notificationService).createAndPush(eq(MANAGER), eq(AppNotification.TYPE_PLAYER_CLAIM_REQUEST),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("PULL: bez znajomości, bez opiekuna i dla własnego gościa -> błędy")
    void pullValidation() {
        as(claimant);
        friends(CLAIMANT, MANAGER, false);
        assertThrows(AccessDeniedException.class, () -> service.requestPull("A", null));

        guest.setManagedByUserId(null);
        assertThrows(IllegalStateException.class, () -> service.requestPull("A", null));

        guest.setManagedByUserId(CLAIMANT);
        assertThrows(IllegalStateException.class, () -> service.requestPull("A", null));
        verify(claimRepository, never()).save(any());
    }

    // ---------- accept ----------

    @Test
    @DisplayName("accept PUSH przez claimanta: LINKED -> MERGING -> ACCEPTED, inne PENDING anulowane, opiekun powiadomiony")
    void acceptPushLinked() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        PlayerClaimRequest other = request("req2", PlayerClaimRequest.DIRECTION_PULL, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(claimRepository.findByPlayerIdAndStatus("A", PlayerClaimRequest.STATUS_PENDING)).thenReturn(List.of(other));
        when(mergeService.decide(guest, CLAIMANT, "Kuba"))
                .thenReturn(new MergeDecision(PlayerClaimRequest.RESOLUTION_LINKED, null, Map.of()));

        ClaimResponse r = service.accept("req1", " Kuba ");

        assertEquals(PlayerClaimRequest.STATUS_ACCEPTED, req.getStatus());
        assertEquals(PlayerClaimRequest.RESOLUTION_LINKED, req.getResolution());
        assertEquals("Kuba", req.getChosenAlias());
        assertNotNull(req.getResolvedAt());
        assertEquals(PlayerClaimRequest.STATUS_ACCEPTED, r.status());
        assertEquals(PlayerClaimRequest.STATUS_CANCELLED, other.getStatus());
        verify(mergeService).execute(PlayerClaimRequest.RESOLUTION_LINKED, "A", null, null, CLAIMANT, "Kuba");
        verify(notificationService).createAndPush(eq(MANAGER), eq(AppNotification.TYPE_PLAYER_CLAIM_ACCEPTED),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("accept PULL przez opiekuna; claimant dostaje powiadomienie")
    void acceptPullByManager() {
        as(manager);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PULL, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(mergeService.decide(guest, CLAIMANT, null))
                .thenReturn(new MergeDecision(PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY, "B", Map.of()));

        service.accept("req1", null);

        assertEquals(PlayerClaimRequest.STATUS_ACCEPTED, req.getStatus());
        assertEquals("B", req.getPlayerBId());
        verify(mergeService).execute(PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY, "A", "B", null, CLAIMANT, null);
        verify(notificationService).createAndPush(eq(CLAIMANT), eq(AppNotification.TYPE_PLAYER_CLAIM_ACCEPTED),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("accept: zapisuje recalcFrom przed scalaniem (MERGING) i przekazuje je do execute")
    void acceptRecalcPersistsPlan() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        LocalDateTime t = LocalDateTime.of(2026, 1, 1, 12, 0);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(mergeService.decide(any(), any(), any()))
                .thenReturn(new MergeDecision(PlayerClaimRequest.RESOLUTION_MERGED_RECALC, "B", Map.of("L1", t)));
        List<String> statusesAtSave = new java.util.ArrayList<>();
        when(claimRepository.save(any(PlayerClaimRequest.class))).thenAnswer(inv -> {
            PlayerClaimRequest r = inv.getArgument(0);
            statusesAtSave.add(r.getStatus());
            return r;
        });

        service.accept("req1", null);

        assertEquals(List.of(PlayerClaimRequest.STATUS_MERGING, PlayerClaimRequest.STATUS_ACCEPTED), statusesAtSave);
        verify(mergeService).execute(PlayerClaimRequest.RESOLUTION_MERGED_RECALC, "A", "B", Map.of("L1", t), CLAIMANT, null);
    }

    @Test
    @DisplayName("accept: gałąź 5 -> BLOCKED, brak wykonania scalania, claimant powiadomiony")
    void acceptBlockedOnSharedMatch() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(mergeService.decide(any(), any(), any())).thenReturn(new MergeDecision(null, "B", Map.of()));

        ClaimResponse r = service.accept("req1", null);

        assertEquals(PlayerClaimRequest.STATUS_BLOCKED, r.status());
        assertEquals("B", req.getPlayerBId());
        assertNull(req.getResolvedAt());
        verify(mergeService, never()).execute(any(), any(), any(), any(), any(), any());
        verify(notificationService).createAndPush(eq(CLAIMANT), eq(AppNotification.TYPE_PLAYER_CLAIM_REQUEST),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("accept: obcy użytkownik i nadawca PUSH nie mogą zaakceptować")
    void acceptOnlyByReceiver() {
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));

        as(manager);
        assertThrows(AccessDeniedException.class, () -> service.accept("req1", null));
        as(AppUser.builder().id("stranger").build());
        assertThrows(AccessDeniedException.class, () -> service.accept("req1", null));
        verifyNoInteractions(mergeService);
    }

    @Test
    @DisplayName("accept: po 7 dniach prośba wygasa (EXPIRED) i nie jest wykonywana")
    void acceptExpired() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, -1);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));

        assertThrows(IllegalStateException.class, () -> service.accept("req1", null));

        assertEquals(PlayerClaimRequest.STATUS_EXPIRED, req.getStatus());
        verifyNoInteractions(mergeService);
    }

    @Test
    @DisplayName("accept: opiekun zmienił się po wysłaniu prośby -> CANCELLED i 409")
    void acceptStaleManager() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        guest.setManagedByUserId("someoneElse");
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));

        assertThrows(IllegalStateException.class, () -> service.accept("req1", null));

        assertEquals(PlayerClaimRequest.STATUS_CANCELLED, req.getStatus());
        verifyNoInteractions(mergeService);
    }

    @Test
    @DisplayName("accept: błąd aliasu z decide() zostawia prośbę w PENDING")
    void acceptAliasConflictKeepsPending() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(mergeService.decide(any(), any(), any())).thenThrow(new IllegalArgumentException("alias zajęty"));

        assertThrows(IllegalArgumentException.class, () -> service.accept("req1", null));

        assertEquals(PlayerClaimRequest.STATUS_PENDING, req.getStatus());
        verify(claimRepository, never()).save(any());
    }

    @Test
    @DisplayName("accept na prośbie w MERGING wznawia zapisaną decyzję bez ponownego decide()")
    void acceptResumesMerging() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_MERGING, 5);
        req.setResolution(PlayerClaimRequest.RESOLUTION_MERGED_DISJOINT);
        req.setPlayerBId("B");
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(playerRepository.findById("A")).thenReturn(Optional.empty());

        service.accept("req1", null);

        verify(mergeService, never()).decide(any(), any(), any());
        verify(mergeService).execute(PlayerClaimRequest.RESOLUTION_MERGED_DISJOINT, "A", "B", null, CLAIMANT, null);
        assertEquals(PlayerClaimRequest.STATUS_ACCEPTED, req.getStatus());
    }

    @Test
    @DisplayName("accept: konto ROLE_USER dostaje onboardingCompleted=true po przejęciu")
    void acceptGrantsPlayerRole() {
        claimant.setRole(AppUser.ROLE_USER);
        claimant.setOnboardingCompleted(false);
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(mergeService.decide(any(), any(), any()))
                .thenReturn(new MergeDecision(PlayerClaimRequest.RESOLUTION_LINKED, null, Map.of()));

        service.accept("req1", null);

        assertEquals(AppUser.ROLE_USER, claimant.getEffectiveRole());
        assertTrue(claimant.isOnboardingDone());
        verify(userRepository).save(claimant);
    }

    // ---------- swap / reject / cancel ----------

    @Test
    @DisplayName("swap: tylko claimant, tylko dla BLOCKED; wykonuje SWAPPED")
    void swapFlow() {
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_BLOCKED, 5);
        req.setPlayerBId("B");
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));
        when(mergeService.decideSwap(guest, CLAIMANT, null))
                .thenReturn(new MergeDecision(PlayerClaimRequest.RESOLUTION_SWAPPED, "B", Map.of()));

        as(manager);
        assertThrows(AccessDeniedException.class, () -> service.swap("req1"));

        as(claimant);
        ClaimResponse r = service.swap("req1");

        assertEquals(PlayerClaimRequest.STATUS_ACCEPTED, r.status());
        assertEquals(PlayerClaimRequest.RESOLUTION_SWAPPED, req.getResolution());
        verify(mergeService).execute(PlayerClaimRequest.RESOLUTION_SWAPPED, "A", "B", null, CLAIMANT, null);
    }

    @Test
    @DisplayName("swap na prośbie PENDING -> 409")
    void swapRequiresBlocked() {
        as(claimant);
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));

        assertThrows(IllegalStateException.class, () -> service.swap("req1"));
        verifyNoInteractions(mergeService);
    }

    @Test
    @DisplayName("reject: adresat (PUSH: claimant, PULL: opiekun) odrzuca; nadawca nie może")
    void rejectByReceiverOnly() {
        PlayerClaimRequest push = request("p", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        PlayerClaimRequest pull = request("q", PlayerClaimRequest.DIRECTION_PULL, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("p")).thenReturn(Optional.of(push));
        when(claimRepository.findById("q")).thenReturn(Optional.of(pull));

        as(manager);
        assertThrows(AccessDeniedException.class, () -> service.reject("p"));
        service.reject("q");
        assertEquals(PlayerClaimRequest.STATUS_REJECTED, pull.getStatus());
        assertEquals(PlayerClaimRequest.STATUS_PENDING, push.getStatus());
    }

    @Test
    @DisplayName("reject: PUSH przez claimanta -> REJECTED i powiadomienie opiekuna")
    void rejectPush() {
        as(claimant);
        PlayerClaimRequest push = request("p", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("p")).thenReturn(Optional.of(push));

        service.reject("p");

        assertEquals(PlayerClaimRequest.STATUS_REJECTED, push.getStatus());
        assertNotNull(push.getResolvedAt());
        verify(notificationService).createAndPush(eq(MANAGER), eq(AppNotification.TYPE_PLAYER_CLAIM_REJECTED),
                any(), any(), any(), any(), any());
        verifyNoInteractions(mergeService);
    }

    @Test
    @DisplayName("reject BLOCKED: tylko claimant (opcja odrzucenia w gałęzi 5)")
    void rejectBlockedByClaimant() {
        PlayerClaimRequest req = request("req1", PlayerClaimRequest.DIRECTION_PULL, PlayerClaimRequest.STATUS_BLOCKED, 5);
        when(claimRepository.findById("req1")).thenReturn(Optional.of(req));

        as(manager);
        assertThrows(AccessDeniedException.class, () -> service.reject("req1"));

        as(claimant);
        service.reject("req1");
        assertEquals(PlayerClaimRequest.STATUS_REJECTED, req.getStatus());
    }

    @Test
    @DisplayName("cancel: tylko autor i tylko PENDING")
    void cancelByInitiatorOnly() {
        PlayerClaimRequest push = request("p", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        when(claimRepository.findById("p")).thenReturn(Optional.of(push));

        as(claimant);
        assertThrows(AccessDeniedException.class, () -> service.cancel("p"));

        as(manager);
        service.cancel("p");
        assertEquals(PlayerClaimRequest.STATUS_CANCELLED, push.getStatus());
        assertThrows(IllegalStateException.class, () -> service.cancel("p"));
    }

    @Test
    @DisplayName("Nieistniejąca prośba -> NoSuchElementException")
    void missingRequest() {
        as(claimant);
        when(claimRepository.findById("nope")).thenReturn(Optional.empty());

        assertThrows(NoSuchElementException.class, () -> service.accept("nope", null));
    }

    @Test
    @DisplayName("list: aktywne prośby obu ról, wygasłe są oznaczane EXPIRED i pomijane")
    void listActiveAndExpire() {
        as(claimant);
        PlayerClaimRequest live = request("live", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_PENDING, 5);
        PlayerClaimRequest stale = request("stale", PlayerClaimRequest.DIRECTION_PULL, PlayerClaimRequest.STATUS_PENDING, -2);
        when(claimRepository.findByClaimantUserIdAndStatus(CLAIMANT, PlayerClaimRequest.STATUS_PENDING)).thenReturn(List.of(live, stale));

        List<ClaimResponse> result = service.list();

        assertEquals(1, result.size());
        assertEquals("live", result.get(0).id());
        assertEquals(PlayerClaimRequest.STATUS_EXPIRED, stale.getStatus());
    }

    // ---------- undo ----------

    @Test
    @DisplayName("undo: były opiekun w oknie 7 dni -> userId=null, managedByUserId przywrócony, previousUserId zapisany")
    void undoWithinWindowRestoresGuest() {
        PlayerLinkService realLink = new PlayerLinkService(playerRepository, mock(MatchRepository.class),
                mock(LeagueRepository.class), mock(CacheManager.class));
        service = new PlayerClaimService(claimRepository, playerRepository, userRepository, friendshipRepository,
                leaguePlayerAliasRepository, accessService, mergeService, realLink, guestManagementService, notificationService);
        when(playerRepository.save(any(Player.class))).thenAnswer(inv -> inv.getArgument(0));
        as(manager);
        realLink.linkToUser(guest, CLAIMANT, "CLAIM");
        assertEquals(MANAGER, guest.getPreviousManagedByUserId());
        assertNull(guest.getManagedByUserId());
        assertNotNull(guest.getClaimedAt());

        service.undo("A");

        assertNull(guest.getUserId());
        assertEquals(MANAGER, guest.getManagedByUserId());
        assertEquals(CLAIMANT, guest.getPreviousUserId());
        assertNull(guest.getClaimedAt());
        verify(guestManagementService).assertCanManageMore(manager);
        verify(notificationService).createAndPush(eq(CLAIMANT), eq(AppNotification.TYPE_PLAYER_CLAIM_UNDONE),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("undo: dokładnie w oknie (6 dni 23 h) dozwolone, po 7 dniach 403 dla opiekuna")
    void undoWindowBoundary() {
        as(manager);
        claimedGuest(LocalDateTime.now().minusDays(7).plusHours(1));
        assertDoesNotThrow(() -> service.undo("A"));
        verify(playerLinkService).unlinkToGuest(guest, MANAGER);

        reset(playerLinkService);
        claimedGuest(LocalDateTime.now().minusDays(7).minusMinutes(1));
        assertThrows(AccessDeniedException.class, () -> service.undo("A"));
        verify(playerLinkService, never()).unlinkToGuest(any(), any());
    }

    @Test
    @DisplayName("undo: obcy użytkownik (nie były opiekun) -> 403")
    void undoByStrangerDenied() {
        as(AppUser.builder().id("stranger").build());
        claimedGuest(LocalDateTime.now().minusDays(1));

        assertThrows(AccessDeniedException.class, () -> service.undo("A"));
        verify(playerLinkService, never()).unlinkToGuest(any(), any());
    }

    @Test
    @DisplayName("undo: ADMIN może cofnąć po 7 dniach, bez sprawdzania limitu gości; opiekun dostaje powiadomienie")
    void undoByAdminAfterWindow() {
        AppUser admin = AppUser.builder().id("admin").build();
        as(admin);
        when(accessService.isAdmin(admin)).thenReturn(true);
        claimedGuest(LocalDateTime.now().minusDays(30));

        service.undo("A");

        verify(playerLinkService).unlinkToGuest(guest, MANAGER);
        verify(guestManagementService, never()).assertCanManageMore(any());
        verify(notificationService).createAndPush(eq(CLAIMANT), eq(AppNotification.TYPE_PLAYER_CLAIM_UNDONE),
                any(), any(), any(), any(), any());
        verify(notificationService).createAndPush(eq(MANAGER), eq(AppNotification.TYPE_PLAYER_CLAIM_UNDONE),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("undo ADMIN: brak previousManagedByUserId -> opiekun z resolveFallbackManager")
    void undoByAdminUsesFallbackManager() {
        AppUser admin = AppUser.builder().id("admin").build();
        as(admin);
        when(accessService.isAdmin(admin)).thenReturn(true);
        claimedGuest(LocalDateTime.now().minusDays(30));
        guest.setPreviousManagedByUserId(null);
        when(playerLinkService.resolveFallbackManager("A", CLAIMANT)).thenReturn("owner");

        service.undo("A");

        verify(playerLinkService).unlinkToGuest(guest, "owner");
    }

    @Test
    @DisplayName("undo: limit FREE opiekuna wyczerpany -> 409, bez odpinania")
    void undoRespectsManagerLimit() {
        as(manager);
        claimedGuest(LocalDateTime.now().minusDays(1));
        doThrow(new IllegalStateException("limit")).when(guestManagementService).assertCanManageMore(manager);

        assertThrows(IllegalStateException.class, () -> service.undo("A"));
        verify(playerLinkService, never()).unlinkToGuest(any(), any());
    }

    @Test
    @DisplayName("undo: profil bez przejęcia (goście, claimedAt=null) -> 409; usunięty przez scalenie -> 404")
    void undoNotApplicable() {
        as(manager);
        assertThrows(IllegalStateException.class, () -> service.undo("A"));

        claimedGuest(LocalDateTime.now().minusDays(1));
        guest.setClaimedAt(null);
        assertThrows(IllegalStateException.class, () -> service.undo("A"));

        when(playerRepository.findById("A")).thenReturn(Optional.empty());
        assertThrows(NoSuchElementException.class, () -> service.undo("A"));
        verify(playerLinkService, never()).unlinkToGuest(any(), any());
    }

    @Test
    @DisplayName("undo po zamianie (SWAPPED): A wraca do opiekuna, B odzyskuje konto, prośba CANCELLED")
    void undoSwapRestoresPreviousProfile() {
        as(manager);
        claimedGuest(LocalDateTime.now().minusDays(1));
        Player b = guest("B", CLAIMANT);
        b.setPreviousUserId(CLAIMANT);
        when(playerRepository.findById("B")).thenReturn(Optional.of(b));
        PlayerClaimRequest accepted = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_ACCEPTED, 5);
        accepted.setResolution(PlayerClaimRequest.RESOLUTION_SWAPPED);
        accepted.setPlayerBId("B");
        when(claimRepository.findFirstByPlayerIdAndStatusOrderByResolvedAtDesc("A", PlayerClaimRequest.STATUS_ACCEPTED))
                .thenReturn(Optional.of(accepted));

        service.undo("A");

        var order = inOrder(playerLinkService);
        order.verify(playerLinkService).unlinkToGuest(guest, MANAGER);
        order.verify(playerLinkService).restoreOwner(b, CLAIMANT);
        assertEquals(PlayerClaimRequest.STATUS_CANCELLED, accepted.getStatus());
    }

    @Test
    @DisplayName("undo po zamianie: B zmienił stan -> 409 i brak jakichkolwiek zmian")
    void undoSwapBlockedWhenProfileChanged() {
        as(manager);
        claimedGuest(LocalDateTime.now().minusDays(1));
        Player b = guest("B", CLAIMANT);
        b.setUserId("someoneElse");
        when(playerRepository.findById("B")).thenReturn(Optional.of(b));
        PlayerClaimRequest accepted = request("req1", PlayerClaimRequest.DIRECTION_PUSH, PlayerClaimRequest.STATUS_ACCEPTED, 5);
        accepted.setResolution(PlayerClaimRequest.RESOLUTION_SWAPPED);
        accepted.setPlayerBId("B");
        when(claimRepository.findFirstByPlayerIdAndStatusOrderByResolvedAtDesc("A", PlayerClaimRequest.STATUS_ACCEPTED))
                .thenReturn(Optional.of(accepted));

        assertThrows(IllegalStateException.class, () -> service.undo("A"));

        verify(playerLinkService, never()).unlinkToGuest(any(), anyString());
        verify(playerLinkService, never()).restoreOwner(any(), any());
        assertEquals(PlayerClaimRequest.STATUS_ACCEPTED, accepted.getStatus());
    }

    // ---------- helpers ----------

    private void as(AppUser user) {
        when(accessService.getCurrentUser()).thenReturn(user);
    }

    private void friends(String a, String b, boolean accepted) {
        Friendship f = Friendship.builder()
                .status(accepted ? Friendship.STATUS_ACCEPTED : Friendship.STATUS_PENDING)
                .build();
        when(friendshipRepository.findByPairKey(Friendship.buildPairKey(a, b))).thenReturn(Optional.of(f));
    }

    private void claimedGuest(LocalDateTime claimedAt) {
        guest.setUserId(CLAIMANT);
        guest.setManagedByUserId(null);
        guest.setPreviousManagedByUserId(MANAGER);
        guest.setClaimedAt(claimedAt);
    }

    private PlayerClaimRequest request(String id, String direction, String status, int validDays) {
        PlayerClaimRequest r = new PlayerClaimRequest();
        r.setId(id);
        r.setPlayerId("A");
        r.setDirection(direction);
        r.setManagerUserId(MANAGER);
        r.setClaimantUserId(CLAIMANT);
        r.setStatus(status);
        r.setExpiresAt(LocalDateTime.now().plusDays(validDays));
        return r;
    }

    private Player guest(String id, String managerId) {
        Player p = new Player();
        p.setId(id);
        p.setAlias("Gosc");
        p.setManagedByUserId(managerId);
        return p;
    }
}
