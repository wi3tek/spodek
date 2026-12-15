package pl.backend.spodek.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.Cacheable;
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
public class LeaguePlayerAliasService {

    public static final int MAX_ALIAS_LENGTH = 24;

    private final LeaguePlayerAliasRepository aliasRepository;
    private final PlayerRepository playerRepository;
    private final LeagueAccessService accessService;
    private final MongoTemplate mongoTemplate;
    private final CacheEvictionService cacheEvictionService;

    public LeaguePlayerAliasService(
            LeaguePlayerAliasRepository aliasRepository,
            PlayerRepository playerRepository,
            LeagueAccessService accessService,
            MongoTemplate mongoTemplate
    ) {
        this(aliasRepository, playerRepository, accessService, mongoTemplate, null);
    }

    @Autowired
    public LeaguePlayerAliasService(
            LeaguePlayerAliasRepository aliasRepository,
            PlayerRepository playerRepository,
            LeagueAccessService accessService,
            MongoTemplate mongoTemplate,
            @Autowired(required = false) CacheEvictionService cacheEvictionService
    ) {
        this.aliasRepository = aliasRepository;
        this.playerRepository = playerRepository;
        this.accessService = accessService;
        this.mongoTemplate = mongoTemplate;
        this.cacheEvictionService = cacheEvictionService;
    }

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

    public record MyLeagueAliasInfo(
            String playerId,
            String globalAlias,
            String leagueAlias,
            String effectiveAlias
    ) {}

    public MyLeagueAliasInfo getMyAlias(AppUser user, String leagueId) {
        Player player = authorizeParticipant(user, leagueId);
        String leagueAlias = aliasRepository.findByLeagueIdAndPlayerId(leagueId, player.getId())
                .map(LeaguePlayerAlias::getLeagueAlias)
                .filter(a -> !a.isBlank())
                .orElse(null);
        String effective = leagueAlias != null ? leagueAlias : player.getAlias();
        return new MyLeagueAliasInfo(player.getId(), player.getAlias(), leagueAlias, effective);
    }

    public MyLeagueAliasInfo setMyAlias(AppUser user, String leagueId, String rawAlias) {
        Player player = authorizeParticipant(user, leagueId);
        String effective = applyAlias(leagueId, player, rawAlias);
        String leagueAlias = effective.equals(player.getAlias())
                ? aliasRepository.findByLeagueIdAndPlayerId(leagueId, player.getId())
                        .map(LeaguePlayerAlias::getLeagueAlias).orElse(null)
                : effective;
        return new MyLeagueAliasInfo(player.getId(), player.getAlias(), leagueAlias, effective);
    }

    public void removeMyAlias(AppUser user, String leagueId) {
        Player player = authorizeParticipant(user, leagueId);
        clearAlias(leagueId, player.getId());
    }

    public String setAlias(AppUser user, String leagueId, String playerId, String rawAlias) {
        Player player = authorize(user, leagueId, playerId);
        return applyAlias(leagueId, player, rawAlias);
    }

    private String applyAlias(String leagueId, Player player, String rawAlias) {
        String playerId = player.getId();
        String alias = InputSanitizer.trimBounded(rawAlias, "Alias w lidze", MAX_ALIAS_LENGTH, false);
        if (alias == null) {
            clearAlias(leagueId, playerId);
            return player.getAlias();
        }
        assertUniqueInLeague(leagueId, playerId, alias);

        LeaguePlayerAlias entry = aliasRepository.findByLeagueIdAndPlayerId(leagueId, playerId)
                .orElseGet(() -> LeaguePlayerAlias.builder().leagueId(leagueId).playerId(playerId).build());
        entry.setLeagueAlias(alias);
        aliasRepository.save(entry);
        evictAliasCaches(leagueId, playerId);
        return alias;
    }

    public String validateAvailableAlias(String leagueId, String playerId, String rawAlias) {
        String alias = InputSanitizer.trimBounded(rawAlias, "Alias w lidze", MAX_ALIAS_LENGTH, false);
        if (alias != null) {
            assertUniqueInLeague(leagueId, playerId, alias);
        }
        return alias;
    }

    public String applyAliasOnRosterAdd(String leagueId, String playerId, String rawAlias) {
        String alias = validateAvailableAlias(leagueId, playerId, rawAlias);
        if (alias == null) {
            return null;
        }
        LeaguePlayerAlias entry = aliasRepository.findByLeagueIdAndPlayerId(leagueId, playerId)
                .orElseGet(() -> LeaguePlayerAlias.builder().leagueId(leagueId).playerId(playerId).build());
        entry.setLeagueAlias(alias);
        aliasRepository.save(entry);
        evictAliasCaches(leagueId, playerId);
        return alias;
    }

    public void removeAlias(AppUser user, String leagueId, String playerId) {
        authorize(user, leagueId, playerId);
        clearAlias(leagueId, playerId);
    }

    private void clearAlias(String leagueId, String playerId) {
        aliasRepository.deleteByLeagueIdAndPlayerId(leagueId, playerId);
        evictAliasCaches(leagueId, playerId);
    }

    /**
     * Przy zmianie globalnego aliasu gracza (claim) zachowuje dotychczasową nazwę w każdej lidze,
     * w której grał - historia lig pozostaje czytelna. Nie nadpisuje istniejących aliasów ligowych
     * i pomija ligę, w której stara nazwa jest już zajęta przez kogoś innego.
     */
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
            evictAliasCaches(leagueId, playerId);
        }
    }

    private void evictAliasCaches(String leagueId, String playerId) {
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForLeaguePlayerAlias(leagueId, playerId);
        }
    }

    private Player authorizeParticipant(AppUser user, String leagueId) {
        if (user == null || user.getId() == null || !accessService.canPlayOrOrganize(user)) {
            throw new AccessDeniedException("Brak uprawnień do zmiany aliasu w lidze");
        }
        accessService.assertCanViewLeague(user, leagueId);
        Player ownPlayer = playerRepository.findFirstByUserId(user.getId())
                .orElseThrow(() -> new IllegalStateException("Nie posiadasz jeszcze profilu gracza."));
        if (!accessService.getMemberLeagueIds(user.getId()).contains(leagueId)) {
            throw new AccessDeniedException("Własny alias ligowy mogą ustawiać wyłącznie uczestnicy tej ligi");
        }
        return ownPlayer;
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

    public void assertAliasAvailableInLeague(String leagueId, String playerId, String alias) {
        if (alias == null || alias.isBlank()) {
            return;
        }
        assertUniqueInLeague(leagueId, playerId, alias.trim());
    }

    public Set<String> getEffectiveNormalizedAliases(String leagueId) {
        Map<String, String> effectiveByPlayer = resolveEffectiveAliasesByPlayerId(leagueId);
        Set<String> normalized = new HashSet<>();
        for (String effective : effectiveByPlayer.values()) {
            String norm = Player.normalizeAlias(effective);
            if (norm != null && !norm.isBlank()) {
                normalized.add(norm);
            }
        }
        return normalized;
    }

    private void assertUniqueInLeague(String leagueId, String playerId, String alias) {
        if (isTakenInLeague(leagueId, playerId, alias)) {
            throw new AliasTakenException("Alias \"" + alias + "\" jest już używany w tej lidze.");
        }
    }

    private boolean isTakenInLeague(String leagueId, String playerId, String alias) {
        String wanted = Player.normalizeAlias(alias);
        if (wanted == null || wanted.isBlank()) {
            return false;
        }
        Map<String, String> effectiveByPlayer = resolveEffectiveAliasesByPlayerId(leagueId);
        for (Map.Entry<String, String> entry : effectiveByPlayer.entrySet()) {
            if (playerId != null && playerId.equals(entry.getKey())) {
                continue;
            }
            if (wanted.equals(Player.normalizeAlias(entry.getValue()))) {
                return true;
            }
        }
        return false;
    }

    private Map<String, String> resolveEffectiveAliasesByPlayerId(String leagueId) {
        Map<String, String> overrides = new HashMap<>();
        for (LeaguePlayerAlias a : aliasRepository.findByLeagueId(leagueId)) {
            if (a.getPlayerId() != null && !a.getPlayerId().isBlank()) {
                overrides.put(a.getPlayerId(), a.getLeagueAlias());
            }
        }
        Set<String> ids = leaguePlayerIds(leagueId);
        ids.addAll(overrides.keySet());
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<String, String> result = new HashMap<>();
        Map<String, Player> byId = new HashMap<>();
        playerRepository.findAllById(ids).forEach(p -> byId.put(p.getId(), p));
        for (String id : ids) {
            String effective = overrides.get(id);
            if (effective == null || effective.isBlank()) {
                Player p = byId.get(id);
                effective = p != null ? p.getAlias() : null;
            }
            if (effective != null && !effective.isBlank()) {
                result.put(id, effective);
            }
        }
        return result;
    }

    private Set<String> leaguePlayerIds(String leagueId) {
        Set<String> ids = new HashSet<>();
        League league = mongoTemplate.findById(leagueId, League.class);
        if (league != null) {
            ids.addAll(league.getRosterPlayerIdsSafe());
        }
        Query q = new Query(Criteria.where("leagueId").is(leagueId));
        ids.addAll(mongoTemplate.findDistinct(q, "homeSide.players.playerId", Match.class, String.class));
        ids.addAll(mongoTemplate.findDistinct(q, "awaySide.players.playerId", Match.class, String.class));
        for (LeaguePlayerAlias a : aliasRepository.findByLeagueId(leagueId)) {
            ids.add(a.getPlayerId());
        }
        ids.removeIf(id -> id == null || id.isBlank());
        return ids;
    }
}
