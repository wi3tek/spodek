package pl.backend.spodek.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.FriendshipRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GuestManagementServiceTest {

    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private FriendshipRepository friendshipRepository;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private NotificationService notificationService;
    @Mock
    private PlayerLinkService playerLinkService;
    @Spy
    private LimitsProperties limitsProperties = new LimitsProperties();

    @InjectMocks
    private GuestManagementService service;

    @Test
    @DisplayName("FREE: 9 gości -> 10. dozwolony, 10 -> 409; odziedziczeni nie zużywają limitu")
    void freeLimitIsTen() {
        AppUser user = AppUser.builder().id("u1").plan(AppUser.PLAN_FREE).build();
        when(accessService.isAdmin(user)).thenReturn(false);
        Player inherited = guest("inh", "u1");
        inherited.setInheritedGuest(true);
        List<Player> ninePlusInherited = new java.util.ArrayList<>(guests("u1", 9));
        ninePlusInherited.add(inherited);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u1"))
                .thenReturn(ninePlusInherited, guests("u1", 10));

        assertDoesNotThrow(() -> service.assertCanManageMore(user));
        assertThrows(IllegalStateException.class, () -> service.assertCanManageMore(user));
    }

    @Test
    @DisplayName("PRO: limit 100; ADMIN bez limitu")
    void proLimitAndAdminUnlimited() {
        AppUser pro = AppUser.builder().id("u1").plan(AppUser.PLAN_PRO).build();
        when(accessService.isAdmin(pro)).thenReturn(false);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u1"))
                .thenReturn(guests("u1", 99), guests("u1", 100));

        assertDoesNotThrow(() -> service.assertCanManageMore(pro));
        assertThrows(IllegalStateException.class, () -> service.assertCanManageMore(pro));

        AppUser admin = AppUser.builder().id("a1").role(AppUser.ROLE_ADMIN).build();
        when(accessService.isAdmin(admin)).thenReturn(true);
        assertDoesNotThrow(() -> service.assertCanManageMore(admin));
    }

    @Test
    @DisplayName("Claim zwalnia slot - limit liczy tylko gości bez userId")
    void claimedGuestFreesSlot() {
        AppUser user = AppUser.builder().id("u1").plan(AppUser.PLAN_FREE).build();
        when(accessService.isAdmin(user)).thenReturn(false);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u1"))
                .thenReturn(guests("u1", 10), guests("u1", 9));

        assertThrows(IllegalStateException.class, () -> service.assertCanManageMore(user));
        assertDoesNotThrow(() -> service.assertCanManageMore(user));
    }

    @Test
    @DisplayName("Transfer: znajomy, zmiana opiekuna, createdBy bez zmian, powiadomienie PLAYER_TRANSFER")
    void transferToFriend() {
        AppUser me = AppUser.builder().id("u1").name("Ja").build();
        AppUser friend = AppUser.builder().id("u2").plan(AppUser.PLAN_FREE).build();
        Player guest = guest("p1", "u1");
        guest.setCreatedBy("creator");
        mockTransfer(me, friend, guest, true);
        when(accessService.isAdmin(me)).thenReturn(false);
        when(accessService.isAdmin(friend)).thenReturn(false);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u2")).thenReturn(List.of());

        service.transferManagement("p1", "u2");

        assertEquals("u2", guest.getManagedByUserId());
        assertEquals("u1", guest.getPreviousManagedByUserId());
        assertEquals("creator", guest.getCreatedBy());
        verify(notificationService).createAndPush(eq("u2"), eq(AppNotification.TYPE_PLAYER_TRANSFER),
                any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("Transfer: obcy użytkownik (nie opiekun, nie admin) dostaje odmowę")
    void transferByStrangerDenied() {
        AppUser me = AppUser.builder().id("u9").build();
        Player guest = guest("p1", "u1");
        when(accessService.getCurrentUser()).thenReturn(me);
        when(accessService.isAdmin(me)).thenReturn(false);
        when(playerRepository.findById("p1")).thenReturn(Optional.of(guest));

        assertThrows(AccessDeniedException.class, () -> service.transferManagement("p1", "u2"));
        verify(playerRepository, never()).save(any());
    }

    @Test
    @DisplayName("Transfer: admin może przekazać cudzego gościa bez limitu znajomości")
    void transferByAdminAllowed() {
        AppUser admin = AppUser.builder().id("a1").name("Admin").build();
        AppUser friend = AppUser.builder().id("u2").build();
        Player guest = guest("p1", "u1");
        when(accessService.getCurrentUser()).thenReturn(admin);
        when(playerRepository.findById(guest.getId())).thenReturn(Optional.of(guest));
        when(userRepository.findById(friend.getId())).thenReturn(Optional.of(friend));
        when(playerRepository.save(any(Player.class))).thenAnswer(inv -> inv.getArgument(0));
        when(accessService.isAdmin(admin)).thenReturn(true);

        service.transferManagement("p1", "u2");

        assertEquals("u2", guest.getManagedByUserId());
    }

    @Test
    @DisplayName("Transfer: cel niebędący znajomym -> odmowa")
    void transferToNonFriendDenied() {
        AppUser me = AppUser.builder().id("u1").build();
        AppUser other = AppUser.builder().id("u2").build();
        mockTransfer(me, other, guest("p1", "u1"), false);
        when(accessService.isAdmin(me)).thenReturn(false);

        assertThrows(AccessDeniedException.class, () -> service.transferManagement("p1", "u2"));
        verify(playerRepository, never()).save(any());
    }

    @Test
    @DisplayName("Transfer: limit FREE celu")
    void transferRespectsTargetLimit() {
        AppUser me = AppUser.builder().id("u1").build();
        AppUser friend = AppUser.builder().id("u2").plan(AppUser.PLAN_FREE).build();
        mockTransfer(me, friend, guest("p1", "u1"), true);
        when(accessService.isAdmin(me)).thenReturn(false);
        when(accessService.isAdmin(friend)).thenReturn(false);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u2")).thenReturn(guests("u2", 10));

        assertThrows(IllegalStateException.class, () -> service.transferManagement("p1", "u2"));
        verify(playerRepository, never()).save(any());
    }

    private List<Player> guests(String managerId, int count) {
        return IntStream.range(0, count).mapToObj(i -> guest("g" + i, managerId)).toList();
    }

    @Test
    @DisplayName("Transfer gracza z kontem (userId != null) -> odmowa")
    void transferLinkedPlayerDenied() {
        AppUser me = AppUser.builder().id("u1").build();
        Player linked = guest("p1", "u1");
        linked.setUserId("u5");
        when(accessService.getCurrentUser()).thenReturn(me);
        when(playerRepository.findById("p1")).thenReturn(Optional.of(linked));

        assertThrows(IllegalStateException.class, () -> service.transferManagement("p1", "u2"));
    }

    private void mockTransfer(AppUser me, AppUser target, Player guest, boolean friends) {
        when(accessService.getCurrentUser()).thenReturn(me);
        when(playerRepository.findById(guest.getId())).thenReturn(Optional.of(guest));
        when(userRepository.findById(target.getId())).thenReturn(Optional.of(target));
        Friendship f = Friendship.builder()
                .status(friends ? Friendship.STATUS_ACCEPTED : Friendship.STATUS_PENDING)
                .build();
        when(friendshipRepository.findByPairKey(Friendship.buildPairKey(me.getId(), target.getId())))
                .thenReturn(Optional.of(f));
        lenient().when(playerRepository.save(any(Player.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private Player guest(String id, String managerId) {
        Player p = new Player();
        p.setId(id);
        p.setAlias("Gosc");
        p.setManagedByUserId(managerId);
        return p;
    }
}
