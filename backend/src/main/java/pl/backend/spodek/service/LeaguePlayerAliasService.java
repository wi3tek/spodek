package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeaguePlayerAlias;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;

/**
 * Alias ligowy (leagueAlias): efektywna nazwa gracza w jednej lidze. Brak rekordu = globalny Player.alias.
 * Unikalność case-insensitive obowiązuje tylko w obrębie ligi (między ligami duplikaty są dozwolone).
 */
@Service
@RequiredArgsConstructor
public class LeaguePlayerAliasService {

    public static final int MAX_ALIAS_LENGTH = 40;

    private final LeaguePlayerAliasRepository aliasRepository;
    private final PlayerRepository playerRepository;
    private final LeagueAccessService accessService;
    private final MongoTemplate mongoTemplate;

    @Cacheable(value = "leaguePlayerAliases", key = "#leagueId")
    public Map<String, String> getAliases(String leagueId) {
        Map<String, String> result = new HashMap<>();
        for (LeaguePlayerAlias a : aliasRepository.findByLeagueId(leagueId)) {
            result.put(a.getPlayerId(), a.getLeagueAlias());
        }
        return Map.copyOf(result);
    }

    /** Mapa graczy z nałożonym aliasem ligowym; obiekty z cache nie są mutowane (kopie tylko dla nadpisanych). */
    public static Map<String, Player> applyTo(Map<String, String> aliases, Map<String, Player> players) {
        if (aliases == null || aliases.isEmpty()) {
            return players;
        }
        Map<String, Player> result = new HashMap<>(players);
        aliases.forEach((playerId, alias) -> {
            Player p = result.get(playerId);
            if (p != null && alias != null && !alias.isBlank()) {
                result.put(playerId, p.copyWithAlias(alias));
            }
        });
        return result;
    }

    @Caching(evict = {
            @CacheEvict(value = "leaguePlayerAliases", key = "#leagueId"),
            @CacheEvict(value = {"liveResponse", "stats", "teamStats", "playerProfileStats"}, allEntries = true)
    })
    public String setAlias(AppUser user, String leagueId, String playerId, String rawAlias) {
        Player player = authorize(user, leagueId, playerId);
        String alias = InputSanitizer.trimBounded(rawAlias, "Alias w lidze", MAX_ALIAS_LENGTH, false);
        if (alias == null) {
            aliasRepository.deleteByLeagueIdAndPlayerId(leagueId, playerId);
            return player.getAlias();
        }
        assertUniqueInLeague(leagueId, playerId, alias);

        LeaguePlayerAlias entry = aliasRepository.findByLeagueIdAndPlayerId(leagueId, playerId)
                .orElseGet(() -> LeaguePlayerAlias.builder().leagueId(leagueId).playerId(playerId).build());
        entry.setLeagueAlias(alias);
        aliasRepository.save(entry);
        return alias;
    }

    public String validateAvailableAlias(String leagueId, String playerId, String rawAlias) {
        String alias = InputSanitizer.trimBounded(rawAlias, "Alias w lidze", MAX_ALIAS_LENGTH, false);
        if (alias != null) {
            assertUniqueInLeague(leagueId, playerId, alias);
        }
        return alias;
    }

    @Caching(evict = {
            @CacheEvict(value = "leaguePlayerAliases", key = "#leagueId"),
            @CacheEvict(value = {"liveResponse", "stats", "teamStats", "playerProfileStats"}, allEntries = true)
    })
    public String applyAliasOnRosterAdd(String leagueId, String playerId, String rawAlias) {
        String alias = validateAvailableAlias(leagueId, playerId, rawAlias);
        if (alias == null) {
            return null;
        }
        LeaguePlayerAlias entry = aliasRepository.findByLeagueIdAndPlayerId(leagueId, playerId)
                .orElseGet(() -> LeaguePlayerAlias.builder().leagueId(leagueId).playerId(playerId).build());
        entry.setLeagueAlias(alias);
        aliasRepository.save(entry);
        return alias;
    }

    @Caching(evict = {
            @CacheEvict(value = "leaguePlayerAliases", key = "#leagueId"),
            @CacheEvict(value = {"liveResponse", "stats", "teamStats", "playerProfileStats"}, allEntries = true)
    })
    public void removeAlias(AppUser user, String leagueId, String playerId) {
        authorize(user, leagueId, playerId);
        aliasRepository.deleteByLeagueIdAndPlayerId(leagueId, playerId);
    }

    /**
     * Przy zmianie globalnego aliasu gracza (claim) zachowuje dotychczasową nazwę w każdej lidze,
     * w której grał - historia lig pozostaje czytelna. Nie nadpisuje istniejących aliasów ligowych
     * i pomija ligę, w której stara nazwa jest już zajęta przez kogoś innego.
     */
    @CacheEvict(value = {"leaguePlayerAliases", "liveResponse", "stats", "teamStats", "playerProfileStats"}, allEntries = true)
    public void preserveAlias(String playerId, String oldAlias) {
        if (playerId == null || oldAlias == null || oldAlias.isBlank()) {
            return;
        }
        Query q = new Query(new Criteria().orOperator(
                Criteria.where("homeSide.players.playerId").is(playerId),
                Criteria.where("awaySide.players.playerId").is(playerId)));
        List<String> leagueIds = mongoTemplate.findDistinct(q, "leagueId", Match.class, String.class);
        for (String leagueId : leagueIds) {
            if (leagueId == null || aliasRepository.findByLeagueIdAndPlayerId(leagueId, playerId).isPresent()) {
                continue;
            }
            if (isTakenInLeague(leagueId, playerId, oldAlias)) {
                continue;
            }
            aliasRepository.save(LeaguePlayerAlias.builder()
                    .leagueId(leagueId).playerId(playerId).leagueAlias(oldAlias.trim()).build());
        }
    }

    private Player authorize(AppUser user, String leagueId, String playerId) {
        League league = accessService.assertCanViewLeague(user, leagueId);
        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje: " + playerId));
        boolean self = user != null && user.getId() != null && user.getId().equals(player.getUserId());
        if (!self && !accessService.canManageLeague(user, league)) {
            throw new AccessDeniedException("Alias w lidze może zmienić właściciel ligi lub sam gracz");
        }
        return player;
    }

    private void assertUniqueInLeague(String leagueId, String playerId, String alias) {
        if (isTakenInLeague(leagueId, playerId, alias)) {
            throw new AliasTakenException("Alias \"" + alias + "\" jest już używany w tej lidze.");
        }
    }

    private boolean isTakenInLeague(String leagueId, String playerId, String alias) {
        String wanted = Player.normalizeAlias(alias);
        Map<String, String> overrides = new HashMap<>();
        for (LeaguePlayerAlias a : aliasRepository.findByLeagueId(leagueId)) {
            overrides.put(a.getPlayerId(), a.getLeagueAlias());
        }
        Set<String> ids = leaguePlayerIds(leagueId);
        ids.addAll(overrides.keySet());
        ids.remove(playerId);
        if (ids.isEmpty()) {
            return false;
        }
        Map<String, Player> byId = new HashMap<>();
        playerRepository.findAllById(ids).forEach(p -> byId.put(p.getId(), p));
        for (String id : ids) {
            String effective = overrides.get(id);
            if (effective == null || effective.isBlank()) {
                Player p = byId.get(id);
                effective = p != null ? p.getAlias() : null;
            }
            if (effective != null && wanted != null && wanted.equals(Player.normalizeAlias(effective))) {
                return true;
            }
        }
        return false;
    }

    private Set<String> leaguePlayerIds(String leagueId) {
        Query q = new Query(Criteria.where("leagueId").is(leagueId));
        Set<String> ids = new HashSet<>();
        ids.addAll(mongoTemplate.findDistinct(q, "homeSide.players.playerId", Match.class, String.class));
        ids.addAll(mongoTemplate.findDistinct(q, "awaySide.players.playerId", Match.class, String.class));
        ids.remove(null);
        return ids;
    }
}
