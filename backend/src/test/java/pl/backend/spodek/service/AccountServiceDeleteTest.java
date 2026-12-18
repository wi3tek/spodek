package pl.backend.spodek.service;

import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.LeagueTeamAliasRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.RefreshTokenRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.SupportThreadRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AccountServiceDeleteTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private LeagueRepository leagueRepository;
    @Mock
    private LeagueTeamAliasRepository leagueTeamAliasRepository;
    @Mock
    private SeasonRepository seasonRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private MatchweekRepository matchweekRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private PlayerRatingHistoryRepository ratingHistoryRepository;
    @Mock
    private RefreshTokenRepository refreshTokenRepository;
    @Mock
    private SupportThreadRepository supportThreadRepository;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private AuthService authService;
    @Mock
    private CacheManager cacheManager;
    @Mock
    private MongoTemplate mongoTemplate;
    @Mock
    private PlayerLinkService playerLinkService;
    @Mock
    private AliasPolicyService aliasPolicyService;
    @Mock
    private LeaguePlayerAliasRepository leaguePlayerAliasRepository;
    @Mock
    private NotificationService notificationService;
    @Mock
    private HttpServletResponse response;

    @InjectMocks
    private AccountService service;

    @Test
    @DisplayName("Usunięcie konta: goście trafiają do jednoznacznego ownera ligi jako inheritedGuest")
    void guestsTransferredAndOwnProfileUnlinked() {
        AppUser me = AppUser.builder().id("u1").email("a@b.c").name("Ja").role(AppUser.ROLE_USER).onboardingCompleted(true).build();
        Player guest = new Player();
        guest.setId("g1");
        guest.setAlias("Gosc");
        guest.setManagedByUserId("u1");
        Player own = new Player();
        own.setId("p1");
        own.setAlias("Ja");
        own.setUserId("u1");

        when(accessService.getCurrentUser()).thenReturn(me);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u1")).thenReturn(List.of(guest));
        when(playerRepository.findByUserId("u1")).thenReturn(List.of(own));
        when(playerLinkService.resolveSingleActiveLeagueOwner(eq("g1"), eq("u1"), any())).thenReturn("owner2");
        when(playerLinkService.resolveSingleActiveLeagueOwner(eq("p1"), eq("u1"), any())).thenReturn("owner2");
        when(leagueRepository.findByOwnerId("u1")).thenReturn(List.of());
        when(userRepository.findAll()).thenReturn(List.of(me));
        when(matchRepository.countByPlayerInvolvement("g1")).thenReturn(1L);
        when(matchRepository.countByPlayerInvolvement("p1")).thenReturn(1L);

        service.deleteMyAccount(null, response);

        assertEquals("owner2", guest.getManagedByUserId());
        assertEquals("u1", guest.getPreviousManagedByUserId());
        assertTrue(guest.isInheritedGuest());
        assertNotNull(guest.getUnlinkedAt());
        verify(playerRepository).save(guest);
        verify(playerLinkService).unlinkToInheritedGuest(own, "owner2");
        verify(userRepository).delete(me);
    }

    @Test
    @DisplayName("Usunięcie konta: konflikt/brak ligi -> osieroceni goście (null) i powiadomienie do ROLE_ADMIN")
    void orphanGuestsNotifyAdmins() {
        AppUser me = AppUser.builder().id("u1").email("a@b.c").name("Ja").role(AppUser.ROLE_USER).onboardingCompleted(true).build();
        AppUser admin = AppUser.builder().id("adm1").email("adm@b.c").role(AppUser.ROLE_ADMIN).build();
        Player own = new Player();
        own.setId("p1");
        own.setAlias("Ja");
        own.setUserId("u1");

        when(accessService.getCurrentUser()).thenReturn(me);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u1")).thenReturn(List.of());
        when(playerRepository.findByUserId("u1")).thenReturn(List.of(own));
        when(playerLinkService.resolveSingleActiveLeagueOwner(eq("p1"), eq("u1"), any())).thenReturn(null);
        when(leagueRepository.findByOwnerId("u1")).thenReturn(List.of());
        when(userRepository.findAll()).thenReturn(List.of(me, admin));
        when(matchRepository.countByPlayerInvolvement("p1")).thenReturn(1L);

        service.deleteMyAccount(null, response);

        verify(playerLinkService).unlinkToInheritedGuest(own, null);
        verify(notificationService).createAndPush(
                eq("adm1"),
                eq(AppNotification.TYPE_PLAYER_TRANSFER),
                any(),
                contains("Ja"),
                isNull(),
                isNull(),
                eq("/admin")
        );
    }
}
