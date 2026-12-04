package pl.backend.spodek.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.cache.CacheManager;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SupportThreadRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.time.LocalDateTime;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class SupportServiceUnlinkTest {

    @Mock
    private SupportThreadRepository threadRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private LeagueAccessService accessService;
    @Mock
    private CacheManager cacheManager;
    @Mock
    private NotificationService notificationService;
    @Mock
    private PlayerLinkService playerLinkService;

    @InjectMocks
    private SupportService service;

    private Player linked;

    @BeforeEach
    void setUp() {
        linked = new Player();
        linked.setId("A");
        linked.setUserId("usr");
        linked.setPreviousManagedByUserId("mgr");
        linked.setClaimedAt(LocalDateTime.now().minusDays(30));
        when(playerRepository.findById("A")).thenReturn(Optional.of(linked));
    }

    @Test
    @DisplayName("Admin bez wskazanego opiekuna: wraca poprzedni opiekun (bez limitu 7 dni)")
    void defaultsToPreviousManager() {
        when(userRepository.existsById("mgr")).thenReturn(true);

        service.unlinkPlayer("A", null);

        verify(playerLinkService).unlinkToGuest(linked, "mgr");
    }

    @Test
    @DisplayName("Admin wskazuje opiekuna jawnie - ma pierwszeństwo przed poprzednim")
    void explicitManagerWins() {
        when(userRepository.findById("other")).thenReturn(Optional.of(AppUser.builder().id("other").build()));

        service.unlinkPlayer("A", "other");

        verify(playerLinkService).unlinkToGuest(linked, "other");
    }

    @Test
    @DisplayName("Poprzedni opiekun nie istnieje albo to dawny user -> fallback (OWNER ligi / admin)")
    void fallbackWhenPreviousUnavailable() {
        when(userRepository.existsById("mgr")).thenReturn(false);
        when(playerLinkService.resolveFallbackManager("A", "usr")).thenReturn("owner");

        service.unlinkPlayer("A", "");
        verify(playerLinkService).unlinkToGuest(linked, "owner");

        reset(playerLinkService);
        linked.setPreviousManagedByUserId("usr");
        when(playerLinkService.resolveFallbackManager("A", "usr")).thenReturn("owner2");
        service.unlinkPlayer("A", null);
        verify(playerLinkService).unlinkToGuest(linked, "owner2");
    }

    @Test
    @DisplayName("Nieistniejący gracz lub opiekun -> NoSuchElementException, bez odpinania")
    void missingEntities() {
        assertThrows(NoSuchElementException.class, () -> service.unlinkPlayer("nope", null));
        when(userRepository.findById("ghost")).thenReturn(Optional.empty());
        assertThrows(NoSuchElementException.class, () -> service.unlinkPlayer("A", "ghost"));
        verify(playerLinkService, never()).unlinkToGuest(any(), any());
    }

    @Test
    @DisplayName("Z prawdziwym PlayerLinkService: po odpięciu previousUserId ustawione, claimedAt=null, userId=null")
    void realUnlinkResetsClaimState() {
        PlayerLinkService real = new PlayerLinkService(playerRepository, mock(MatchRepository.class),
                mock(LeagueRepository.class), cacheManager);
        service = new SupportService(threadRepository, userRepository, playerRepository, matchRepository,
                accessService, cacheManager, notificationService, real);
        when(userRepository.existsById("mgr")).thenReturn(true);
        when(playerRepository.save(any(Player.class))).thenAnswer(inv -> inv.getArgument(0));

        service.unlinkPlayer("A", null);

        assertNull(linked.getUserId());
        assertEquals("usr", linked.getPreviousUserId());
        assertEquals("mgr", linked.getManagedByUserId());
        assertNull(linked.getClaimedAt());
    }
}
