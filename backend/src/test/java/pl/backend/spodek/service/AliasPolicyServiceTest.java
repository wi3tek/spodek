package pl.backend.spodek.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.cache.CacheManager;
import org.springframework.cache.concurrent.ConcurrentMapCache;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AliasPolicyServiceTest {

    @Mock
    private PlayerRepository playerRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private CacheManager cacheManager;

    private AliasPolicyService service;

    @BeforeEach
    void setUp() {
        service = new AliasPolicyService(playerRepository, userRepository, cacheManager);
        when(cacheManager.getCache(any())).thenAnswer(inv -> new ConcurrentMapCache(inv.getArgument(0)));
        when(playerRepository.save(any(Player.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    @DisplayName("changeGlobalAlias: zapisuje Player.alias i synchronizuje AppUser.name")
    void changeAliasSyncsUserName() {
        AppUser user = user("u1", "Stara");
        Player player = player("p1", "Stara", "u1");

        service.changeGlobalAlias(user, player, "  Nowa  ");

        assertEquals("Nowa", player.getAlias());
        assertEquals("nowa", player.getAliasNormalized());
        assertEquals("Nowa", user.getName());
        verify(userRepository).save(user);
    }

    @Test
    @DisplayName("changeGlobalAlias: alias zajęty (case-insensitive) przez inny profil konta -> AliasTakenException")
    void changeAliasRejectsTakenByPlayer() {
        AppUser user = user("u1", "Stara");
        Player player = player("p1", "Stara", "u1");
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("nowa"))
                .thenReturn(List.of(player("p2", "NOWA", "u2")));

        assertThrows(AliasTakenException.class, () -> service.changeGlobalAlias(user, player, "Nowa"));
        assertEquals("Stara", player.getAlias());
        assertEquals("Stara", user.getName());
        verify(playerRepository, never()).save(any(Player.class));
    }

    @Test
    @DisplayName("changeGlobalAlias: alias równy cudzemu AppUser.name -> AliasTakenException")
    void changeAliasRejectsTakenByForeignUserName() {
        AppUser user = user("u1", "Stara");
        Player player = player("p1", "Stara", "u1");
        when(userRepository.findByNameIgnoreCase("nowa")).thenReturn(List.of(user("u3", "NOWA")));

        assertThrows(AliasTakenException.class, () -> service.changeGlobalAlias(user, player, "nowa"));
    }

    @Test
    @DisplayName("changeGlobalAlias: własny alias/nazwa nie koliduje sam ze sobą (zmiana wielkości liter)")
    void changeAliasAllowsOwnCaseChange() {
        AppUser user = user("u1", "kuba");
        Player player = player("p1", "kuba", "u1");
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("kuba")).thenReturn(List.of(player));
        when(userRepository.findByNameIgnoreCase("Kuba")).thenReturn(List.of(user));

        service.changeGlobalAlias(user, player, "Kuba");

        assertEquals("Kuba", player.getAlias());
        assertEquals("Kuba", user.getName());
    }

    @Test
    @DisplayName("changeGlobalAlias: pusty alias i > 24 znaków -> IllegalArgumentException")
    void changeAliasValidatesLength() {
        AppUser user = user("u1", "A");
        Player player = player("p1", "A", "u1");
        assertThrows(IllegalArgumentException.class, () -> service.changeGlobalAlias(user, player, "  "));
        assertThrows(IllegalArgumentException.class, () -> service.changeGlobalAlias(user, player, "x".repeat(25)));
    }

    @Test
    @DisplayName("resolveUniqueAlias: skraca do 24 znaków i dodaje sufiks przy kolizji")
    void resolveUniqueAlias() {
        when(playerRepository.findByAliasNormalizedAndUserIdIsNotNull("jan")).thenReturn(List.of(player("p2", "Jan", "u2")));

        assertEquals("Jan #1", service.resolveUniqueAlias("Jan", null));
        assertEquals(AliasPolicyService.MAX_ALIAS_LENGTH, service.resolveUniqueAlias("x".repeat(60), null).length());
        assertEquals("Gracz", service.resolveUniqueAlias(" ", null));
    }


    @Test
    @DisplayName("syncUserName(userId): brak zapisu, gdy nazwa już równa aliasowi")
    void syncUserNameNoop() {
        AppUser user = user("u1", "Kuba");
        when(userRepository.findById("u1")).thenReturn(java.util.Optional.of(user));

        service.syncUserName("u1", "Kuba");
        verify(userRepository, never()).save(any(AppUser.class));

        service.syncUserName("u1", "Kuba2");
        assertEquals("Kuba2", user.getName());
        verify(userRepository).save(user);
    }

    private AppUser user(String id, String name) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setName(name);
        u.setEmail(id + "@x.pl");
        return u;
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
