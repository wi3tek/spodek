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
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Player;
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
    private HttpServletResponse response;

    @InjectMocks
    private AccountService service;

    @Test
    @DisplayName("Usunięcie konta: goście trafiają do ownera ligi, własny profil zostaje gościem")
    void guestsTransferredAndOwnProfileUnlinked() {
        AppUser me = AppUser.builder().id("u1").email("a@b.c").role(AppUser.ROLE_PLAYER).build();
        Player guest = new Player();
        guest.setId("g1");
        guest.setManagedByUserId("u1");
        Player own = new Player();
        own.setId("p1");
        own.setUserId("u1");

        when(accessService.getCurrentUser()).thenReturn(me);
        when(playerRepository.findByManagedByUserIdAndUserIdIsNull("u1")).thenReturn(List.of(guest));
        when(playerRepository.findByUserId("u1")).thenReturn(List.of(own));
        when(playerLinkService.resolveFallbackManager("g1", "u1")).thenReturn("owner2");
        when(playerLinkService.resolveFallbackManager("p1", "u1")).thenReturn("owner2");
        when(leagueRepository.findByOwnerId("u1")).thenReturn(List.of());
        when(userRepository.findAll()).thenReturn(List.of(me));

        service.deleteMyAccount(null, response);

        assertEquals("owner2", guest.getManagedByUserId());
        assertEquals("u1", guest.getPreviousManagedByUserId());
        verify(playerRepository).save(guest);
        verify(playerLinkService).unlinkToGuest(own, "owner2");
        verify(userRepository).delete(me);
    }
}
