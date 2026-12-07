package pl.backend.spodek.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.security.access.AccessDeniedException;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.TeamRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AdminServiceGuestTest {

    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private TeamRepository teamRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private LeagueRepository leagueRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private MongoTemplate mongoTemplate;
    @Mock
    private GuestManagementService guestManagementService;
    @Mock
    private AliasPolicyService aliasPolicyService;
    @Mock
    private LeaguePlayerAliasService leaguePlayerAliasService;
    @Mock
    private PlayerLinkService playerLinkService;

    @InjectMocks
    private AdminService service;

    @Test
    @DisplayName("Nowy gość: opiekun = bieżący user, createdBy nietknięty, sprawdzany limit")
    void newGuestGetsManager() {
        AppUser me = AppUser.builder().id("u1").build();
        when(accessService.getCurrentUser()).thenReturn(me);
        when(accessService.isAdmin(me)).thenReturn(false);
        when(leagueRepository.countByOwnerId("u1")).thenReturn(1L);
        when(playerRepository.findByAliasNormalizedAndManagedByUserId("kuba", "u1")).thenReturn(List.of());
        when(playerRepository.save(any(Player.class))).thenAnswer(inv -> inv.getArgument(0));

        Player candidate = new Player();
        candidate.setAlias("Kuba");
        Player saved = service.savePlayer(candidate);

        assertEquals("u1", saved.getManagedByUserId());
        assertNull(saved.getUserId());
        assertNull(saved.getCreatedBy());
        verify(guestManagementService).assertCanManageMore(me);
    }

    @Test
    @DisplayName("Legacy gość bez opiekuna: zarządza owner ligi i admin, obcy nie")
    void legacyGuestManagement() {
        Player legacy = new Player();
        legacy.setId("p1");
        legacy.setAlias("Stary");
        Match m = new Match();
        m.setLeagueId("l1");
        League league = new League();
        league.setId("l1");
        when(playerRepository.findById("p1")).thenReturn(Optional.of(legacy));
        when(matchRepository.findByPlayerInvolvement("p1")).thenReturn(List.of(m));
        when(matchRepository.countByPlayerInvolvement("p1")).thenReturn(0L);
        when(leagueRepository.findByOwnerId("owner")).thenReturn(List.of(league));
        when(leagueRepository.findByOwnerId("stranger")).thenReturn(List.of());

        AppUser owner = AppUser.builder().id("owner").build();
        AppUser stranger = AppUser.builder().id("stranger").build();
        AppUser admin = AppUser.builder().id("admin").build();

        when(accessService.getCurrentUser()).thenReturn(stranger);
        when(accessService.isAdmin(stranger)).thenReturn(false);
        assertThrows(AccessDeniedException.class, () -> service.deletePlayer("p1"));

        when(accessService.getCurrentUser()).thenReturn(owner);
        when(accessService.isAdmin(owner)).thenReturn(false);
        assertDoesNotThrow(() -> service.deletePlayer("p1"));

        when(accessService.getCurrentUser()).thenReturn(admin);
        when(accessService.isAdmin(admin)).thenReturn(true);
        assertDoesNotThrow(() -> service.deletePlayer("p1"));
    }

    @Test
    @DisplayName("Gość z opiekunem nie jest zarządzany przez ownera ligi")
    void managedGuestNotManagedByLeagueOwner() {
        Player guest = new Player();
        guest.setId("p1");
        guest.setManagedByUserId("manager");
        AppUser owner = AppUser.builder().id("owner").build();
        when(accessService.getCurrentUser()).thenReturn(owner);
        when(accessService.isAdmin(owner)).thenReturn(false);
        when(playerRepository.findById("p1")).thenReturn(Optional.of(guest));

        assertThrows(AccessDeniedException.class, () -> service.deletePlayer("p1"));
    }

    @Test
    @DisplayName("Duplikat aliasu gościa: u różnych opiekunów OK, u tego samego blokada")
    void guestAliasUniquePerManager() {
        Player a = new Player();
        a.setManagedByUserId("m1");
        Player existing = new Player();
        existing.setId("other");
        when(playerRepository.findByAliasNormalizedAndManagedByUserId("kuba", "m1")).thenReturn(List.of(existing));
        when(playerRepository.findByAliasNormalizedAndManagedByUserId("kuba", "m2")).thenReturn(List.of());

        assertThrows(IllegalStateException.class, () -> service.assertAliasUnique("Kuba", a));

        Player b = new Player();
        b.setManagedByUserId("m2");
        assertDoesNotThrow(() -> service.assertAliasUnique("Kuba", b));
    }

    @Test
    @DisplayName("Alias podpiętego gracza jest globalnie unikalny")
    void linkedAliasGloballyUnique() {
        Player existing = new Player();
        existing.setId("other");
        existing.setUserId("u2");
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("kuba")).thenReturn(List.of(existing));

        Player candidate = new Player();
        candidate.setUserId("u1");

        assertThrows(IllegalStateException.class, () -> service.assertAliasUnique("Kuba", candidate));
    }
}
