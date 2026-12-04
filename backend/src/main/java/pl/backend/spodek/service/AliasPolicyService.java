package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.InputSanitizer;

import java.util.List;

/**
 * Polityka globalnego aliasu: {@code AppUser.name} = {@code Player.alias} (nazwa profilu).
 * Alias jest unikalny wśród profili podpiętych do kont oraz względem cudzych {@code AppUser.name}
 * (bez rozróżniania wielkości liter). Goście mogą mieć duplikaty.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AliasPolicyService {

    public static final int MAX_ALIAS_LENGTH = 40;
    private static final List<String> ALIAS_CACHES = List.of(
            "playersCache", "playerProfileStats", "stats", "liveResponse", "teamStats");

    private final PlayerRepository playerRepository;
    private final UserRepository userRepository;
    private final CacheManager cacheManager;

    /** Przycina i waliduje alias (wymagany, max 40 znaków); IllegalArgumentException przy błędzie. */
    public String validateAlias(String rawAlias) {
        return InputSanitizer.trimBounded(rawAlias, "Ksywka gracza", MAX_ALIAS_LENGTH, true);
    }

    public boolean isGlobalAliasFree(String alias, String exceptUserId) {
        String normalized = Player.normalizeAlias(alias);
        if (normalized == null || normalized.isBlank()) {
            return false;
        }
        boolean takenByPlayer = playerRepository.findByAliasNormalizedAndUserIdIsNotNull(normalized).stream()
                .anyMatch(p -> !p.getUserId().equals(exceptUserId));
        return !takenByPlayer && !isUserNameTaken(alias, exceptUserId);
    }

    /** Czy alias koliduje z cudzym AppUser.name (case-insensitive). */
    public boolean isUserNameTaken(String alias, String exceptUserId) {
        return userRepository.findByNameIgnoreCase(alias.trim()).stream()
                .anyMatch(u -> !u.getId().equals(exceptUserId));
    }

    public void assertGlobalAliasFree(String alias, String exceptUserId) {
        if (!isGlobalAliasFree(alias, exceptUserId)) {
            throw new AliasTakenException("Alias \"" + alias.trim() + "\" jest już zajęty przez inne konto - wybierz inny.");
        }
    }

    /**
     * Jedyna ścieżka zmiany aliasu profilu konta: zapisuje Player.alias + aliasNormalized
     * i synchronizuje AppUser.name. Rzuca AliasTakenException (ALIAS_TAKEN) przy kolizji.
     */
    public Player changeGlobalAlias(AppUser user, Player player, String rawAlias) {
        String alias = validateAlias(rawAlias);
        assertGlobalAliasFree(alias, user.getId());

        player.setAlias(alias);
        player.syncAliasNormalized();
        Player saved;
        try {
            saved = playerRepository.save(player);
        } catch (DuplicateKeyException ex) {
            throw new AliasTakenException("Alias \"" + alias + "\" jest już zajęty przez inne konto - wybierz inny.");
        }
        syncUserName(user, alias);
        evictAliasCaches();
        return saved;
    }

    /** Ustawia AppUser.name = alias (bez zmian, gdy już równe). */
    public void syncUserName(AppUser user, String alias) {
        if (user == null || alias == null || alias.equals(user.getName())) {
            return;
        }
        String oldName = user.getName();
        user.setName(alias);
        try {
            userRepository.save(user);
        } catch (DuplicateKeyException ex) {
            user.setName(oldName);
            throw new AliasTakenException("Nazwa \"" + alias + "\" jest już zajęta przez inne konto - wybierz inny alias.");
        }
        evictUserDetails(user, oldName);
    }

    public void syncUserName(String userId, String alias) {
        if (userId == null || userId.isBlank()) {
            return;
        }
        userRepository.findById(userId).ifPresent(u -> syncUserName(u, alias));
    }

    /** Wolny globalnie alias na bazie podanej nazwy (≤ 40 znaków, sufiks " #n" przy kolizji). */
    public String resolveUniqueAlias(String base, String exceptUserId) {
        String trimmed = base == null ? "" : base.trim();
        if (trimmed.isEmpty()) {
            trimmed = "Gracz";
        }
        String root = trimmed.length() > MAX_ALIAS_LENGTH ? trimmed.substring(0, MAX_ALIAS_LENGTH).trim() : trimmed;
        if (isGlobalAliasFree(root, exceptUserId)) {
            return root;
        }
        for (int i = 1; i <= 50; i++) {
            String suffix = " #" + i;
            String head = root.length() + suffix.length() > MAX_ALIAS_LENGTH
                    ? root.substring(0, MAX_ALIAS_LENGTH - suffix.length()).trim()
                    : root;
            String candidate = head + suffix;
            if (isGlobalAliasFree(candidate, exceptUserId)) {
                return candidate;
            }
        }
        throw new AliasTakenException("Nie udało się dobrać wolnego aliasu dla \"" + root + "\".");
    }

    public void evictAliasCaches() {
        for (String name : ALIAS_CACHES) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) {
                cache.clear();
            }
        }
    }

    private void evictUserDetails(AppUser user, String oldName) {
        Cache cache = cacheManager.getCache("userDetailsCache");
        if (cache != null) {
            if (user.getEmail() != null) cache.evict(user.getEmail());
            if (oldName != null) cache.evict(oldName);
            if (user.getName() != null) cache.evict(user.getName());
        }
        evictAliasCaches();
    }
}
