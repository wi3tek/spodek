package pl.backend.spodek.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.backend.spodek.dto.RestDtos.MyPlayersOverviewResponse;
import pl.backend.spodek.dto.RestDtos.SelfPlayerUpsertRequest;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PlayerSelfServiceTest {

    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private LeagueRepository leagueRepository;
    @Mock
    private PlayerRatingHistoryRepository ratingHistoryRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private AdminService adminService;
    @Mock
    private SupportService supportService;
    @Mock
    private AliasPolicyService aliasPolicyService;
    @Mock
    private GuestManagementService guestManagementService;

    @InjectMocks
    private PlayerSelfService service;

    @Test
    @DisplayName("Drugi createMyPlayer jest odrzucany dla FREE i PRO")
    void secondPlayerIsRejectedForEveryPlan() {
        for (String plan : List.of("FREE", "PRO")) {
            AppUser user = AppUser.builder().id("u1").plan(plan).build();
            when(accessService.getCurrentUser()).thenReturn(user);
            when(playerRepository.countByUserId("u1")).thenReturn(1L);

            assertThrows(IllegalStateException.class,
                    () -> service.createMyPlayer(new SelfPlayerUpsertRequest("Janek", null)));
        }
        verify(playerRepository, never()).save(any());
    }

    @Test
    @DisplayName("Overview: po utworzeniu profilu canCreateMore=false, limit 1, bez unlimited")
    void overviewReflectsOneToOne() {
        AppUser user = AppUser.builder().id("u1").plan("PRO").build();
        Player existing = new Player();
        existing.setId("p1");
        existing.setAlias("Janek");
        when(accessService.getCurrentUser()).thenReturn(user);
        when(playerRepository.findByUserId("u1")).thenReturn(List.of(existing));
        when(guestManagementService.isUnlimitedGuests(user)).thenReturn(false);
        when(guestManagementService.resolveMaxManagedGuests(user)).thenReturn(100);

        MyPlayersOverviewResponse overview = service.getMyPlayersOverview();

        assertEquals(1, overview.maxAllowed());
        assertFalse(overview.unlimited());
        assertFalse(overview.canCreateMore());
        assertEquals(100, overview.maxManagedGuests());
        assertEquals(1, overview.players().size());
    }

    @Test
    @DisplayName("Overview bez profilu: canCreateMore=true")
    void overviewAllowsCreationWhenNoPlayer() {
        AppUser user = AppUser.builder().id("u1").plan("FREE").build();
        when(accessService.getCurrentUser()).thenReturn(user);
        when(playerRepository.findByUserId("u1")).thenReturn(List.of());

        assertTrue(service.getMyPlayersOverview().canCreateMore());
    }
}
