package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

/** Wspólna logika podpinania/odpinania profilu gracza od konta (admin, usuwanie konta, claimy). */
@Slf4j
@Service
@RequiredArgsConstructor
public class PlayerLinkService {

    private static final List<String> CACHES = List.of("playersCache", "userDetailsCache", "playerProfileStats", "stats");

    private final PlayerRepository playerRepository;
    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final CacheManager cacheManager;

    /** Podpina gościa do konta; dotychczasowy opiekun trafia do previousManagedByUserId. */
    public Player linkToUser(Player player, String userId, String via) {
        player.setPreviousManagedByUserId(player.getManagedByUserId());
        player.setManagedByUserId(null);
        player.setUserId(userId);
        player.setClaimedAt(LocalDateTime.now());
        player.setInheritedGuest(false);
        player.setUnlinkedAt(null);
        Player saved = playerRepository.save(player);
        evictCaches();
        log.info("🔗 Profil {} podpięty do konta {} (via {})", saved.getId(), userId, via);
        return saved;
    }

    /** Odpina profil od konta - profil zostaje gościem zarządzanym przez newManagerId (może być null). */
    public Player unlinkToGuest(Player player, String newManagerId) {
        player.setPreviousUserId(player.getUserId());
        player.setUserId(null);
        player.setManagedByUserId(newManagerId);
        player.setClaimedAt(null);
        Player saved = playerRepository.save(player);
        evictCaches();
        log.info("🔓 Profil {} odpięty od konta {} (nowy właściciel: {})", saved.getId(), saved.getPreviousUserId(),
                newManagerId);
        return saved;
    }

    /** Odpina profil po usunięciu konta — oznacza jako gościa odziedziczonego (nie zużywa limitu FREE/PRO). */
    public Player unlinkToInheritedGuest(Player player, String newManagerId) {
        player.setInheritedGuest(true);
        player.setUnlinkedAt(LocalDateTime.now());
        return unlinkToGuest(player, newManagerId);
    }

    /** Cofnięcie zamiany profilu: przywraca profil właścicielowi konta bez śladów po odpięciu. */
    public Player restoreOwner(Player player, String userId) {
        player.setUserId(userId);
        player.setManagedByUserId(null);
        player.setPreviousUserId(null);
        player.setPreviousManagedByUserId(null);
        player.setClaimedAt(null);
        player.setInheritedGuest(false);
        player.setUnlinkedAt(null);
        Player saved = playerRepository.save(player);
        evictCaches();
        log.info("↩️ Profil {} przywrócony kontu {}", saved.getId(), userId);
        return saved;
    }

    /**
     * Wyznacza jednoznacznego aktywnego właściciela ligi (różnego od excludeUserId),
     * gdy wszystkie mecze gracza w aktywnych ligach należą do jednego właściciela.
     * Gdy brak aktywnych lig lub >= 2 różnych właścicieli -> null (osierocony).
     */
    public String resolveSingleActiveLeagueOwner(String playerId, String excludeUserId, Predicate<String> ownerExists) {
        Set<String> leagueIds = new LinkedHashSet<>();
        for (Match m : matchRepository.findByPlayerInvolvement(playerId)) {
            if (m.getLeagueId() != null && !m.getLeagueId().isBlank()) {
                leagueIds.add(m.getLeagueId());
            }
        }
        if (leagueIds.isEmpty()) {
            return null;
        }
        Set<String> activeOwners = new LinkedHashSet<>();
        for (League league : leagueRepository.findAllById(leagueIds)) {
            if ("ARCHIVED".equalsIgnoreCase(league.getStatus())) {
                continue;
            }
            String ownerId = league.getOwnerId();
            if (ownerId != null && !ownerId.isBlank()
                    && !ownerId.equals(excludeUserId)
                    && (ownerExists == null || ownerExists.test(ownerId))) {
                activeOwners.add(ownerId);
            }
        }
        return activeOwners.size() == 1 ? activeOwners.iterator().next() : null;
    }

    /** Właściciel ligi z największą liczbą meczów gracza (poza excludeUserId); null, gdy brak. */
    public String resolveFallbackManager(String playerId, String excludeUserId) {
        Map<String, Long> matchesPerLeague = new HashMap<>();
        for (Match m : matchRepository.findByPlayerInvolvement(playerId)) {
            if (m.getLeagueId() != null && !m.getLeagueId().isBlank()) {
                matchesPerLeague.merge(m.getLeagueId(), 1L, Long::sum);
            }
        }
        return matchesPerLeague.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .map(e -> leagueRepository.findById(e.getKey()).map(League::getOwnerId).orElse(null))
                .filter(ownerId -> ownerId != null && !ownerId.isBlank() && !ownerId.equals(excludeUserId))
                .findFirst()
                .orElse(null);
    }

    public void evictCaches() {
        for (String name : CACHES) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) {
                cache.clear();
            }
        }
    }
}
