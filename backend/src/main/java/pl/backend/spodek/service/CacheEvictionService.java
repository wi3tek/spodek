package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.SeasonRepository;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Celowane unieważnianie cache'y domenowych per leagueId / seasonId / seasonCode / playerId
 * zamiast globalnego czyszczenia całych przestrzeni (allEntries = true).
 */
@Service
@RequiredArgsConstructor
public class CacheEvictionService {

    private static final List<String> ALL_DOMAIN_CACHES = List.of(
            "playersCache",
            "teamsCache",
            "seasonById",
            "seasonByCode",
            "leagueIdBySeason",
            "seasonTable",
            "matchesBySeason",
            "leagueMatchNumbers",
            "liveResponse",
            "stats",
            "teamStats",
            "leagueTeamAliases",
            "leaguePlayerAliases",
            "leagueGlobalTable",
            "playerProfileStats",
            "playerCareerStats"
    );

    private final CacheManager cacheManager;
    private final SeasonRepository seasonRepository;
    private final LeagueRepository leagueRepository;
    private final MongoTemplate mongoTemplate;

    public void evictForMatchChange(String leagueId, String seasonId, Collection<String> affectedPlayerIds) {
        evictSeasonCachesBySeasonIdAndCode(seasonId, null);
        if (leagueId != null && !leagueId.isBlank()) {
            evictLeagueAggregates(leagueId);
        }
        if (affectedPlayerIds != null && !affectedPlayerIds.isEmpty()) {
            evictPlayerCareerStatsForPlayers(affectedPlayerIds);
        }
    }

    public void evictForLiveMatchUpdateEvent(String seasonCode, String leagueId, String seasonId) {
        evictSeasonCachesBySeasonIdAndCode(seasonId, seasonCode);
        if (leagueId != null && !leagueId.isBlank()) {
            evictLeagueAggregates(leagueId);
            evictPlayerCareerStatsForLeagueIfCached(leagueId);
        }
    }

    public void evictForSeasonUpdate(String leagueId, String seasonId, String seasonCode) {
        if (seasonId != null && !seasonId.isBlank()) {
            evictKey("seasonById", seasonId);
            evictKey("seasonTable", seasonId);
        }
        if (seasonCode != null && !seasonCode.isBlank()) {
            evictKey("seasonByCode", seasonCode);
            evictKey("liveResponse", seasonCode);
        }
        if (leagueId != null && !leagueId.isBlank()) {
            evictStatsForLeague(leagueId);
            evictKey("leagueGlobalTable", leagueId);
            evictPlayerCareerStatsForLeagueIfCached(leagueId);
        }
    }

    public void evictForSeasonDelete(String leagueId, String seasonId, String seasonCode) {
        if (seasonId != null && !seasonId.isBlank()) {
            evictKey("seasonById", seasonId);
            evictKey("leagueIdBySeason", seasonId);
            evictKey("seasonTable", seasonId);
            evictKey("matchesBySeason", seasonId);
        }
        if (seasonCode != null && !seasonCode.isBlank()) {
            evictKey("seasonByCode", seasonCode);
            evictKey("liveResponse", seasonCode);
        }
        if (leagueId != null && !leagueId.isBlank()) {
            evictKey("leagueMatchNumbers", leagueId);
            evictLeagueAggregates(leagueId);
            evictPlayerCareerStatsForLeagueIfCached(leagueId);
        }
    }

    public void evictForLeaguePlayerAlias(String leagueId, String playerId) {
        if (leagueId != null && !leagueId.isBlank()) {
            evictKey("leaguePlayerAliases", leagueId);
            evictKey("leagueGlobalTable", leagueId);
            evictStatsForLeague(leagueId);
            evictPlayerProfileStatsForLeague(leagueId);
            evictLeagueSeasonsTablesAndLive(leagueId);
        }
        if (playerId != null && !playerId.isBlank()) {
            evictPlayerCareerStatsForPlayers(List.of(playerId));
        }
    }

    public void evictForNewPlayer(String rosterLeagueId) {
        clearCache("playersCache");
        if (rosterLeagueId != null && !rosterLeagueId.isBlank()) {
            evictKey("leagueGlobalTable", rosterLeagueId);
        }
    }

    public void evictForPlayer(String playerId, Collection<String> extraLeagueIds) {
        clearCache("playersCache");
        if (playerId == null || playerId.isBlank()) {
            return;
        }
        evictPlayerProfileStatsForPlayer(playerId);
        evictPlayerCareerStatsForPlayers(List.of(playerId));

        Set<String> affectedLeagueIds = new LinkedHashSet<>();
        if (extraLeagueIds != null) {
            extraLeagueIds.stream().filter(id -> id != null && !id.isBlank()).forEach(affectedLeagueIds::add);
        }

        Query playerMatchQuery = new Query(new Criteria().orOperator(
                Criteria.where("homeSide.players.playerId").is(playerId),
                Criteria.where("awaySide.players.playerId").is(playerId)
        ));
        mongoTemplate.findDistinct(playerMatchQuery, "leagueId", Match.class, String.class)
                .stream()
                .filter(id -> id != null && !id.isBlank())
                .forEach(affectedLeagueIds::add);

        List<String> affectedSeasonIds = mongoTemplate.findDistinct(playerMatchQuery, "seasonId", Match.class, String.class);
        for (String sId : affectedSeasonIds) {
            if (sId != null && !sId.isBlank()) {
                evictKey("seasonTable", sId);
                evictKey("matchesBySeason", sId);
                evictLiveResponseBySeasonId(sId);
            }
        }

        for (League league : mongoTemplate.find(new Query(Criteria.where("rosterPlayerIds").is(playerId)), League.class)) {
            if (league.getId() != null) {
                affectedLeagueIds.add(league.getId());
            }
        }

        for (String leagueId : affectedLeagueIds) {
            evictLeagueAggregates(leagueId);
        }
    }

    public void evictForTeams(Collection<String> teamIds) {
        clearCache("teamsCache");
        if (teamIds == null || teamIds.isEmpty()) {
            return;
        }
        Query teamMatchQuery = new Query(new Criteria().orOperator(
                Criteria.where("homeSide.teamId").in(teamIds),
                Criteria.where("awaySide.teamId").in(teamIds)
        ));
        for (String leagueId : mongoTemplate.findDistinct(teamMatchQuery, "leagueId", Match.class, String.class)) {
            if (leagueId != null && !leagueId.isBlank()) {
                evictStatsForLeague(leagueId);
                evictKey("teamStats", leagueId);
            }
        }
        for (String seasonId : mongoTemplate.findDistinct(teamMatchQuery, "seasonId", Match.class, String.class)) {
            if (seasonId != null && !seasonId.isBlank()) {
                evictKey("seasonTable", seasonId);
                evictKey("matchesBySeason", seasonId);
                evictLiveResponseBySeasonId(seasonId);
            }
        }
    }

    public void evictMatchesBySeason(String seasonId) {
        if (seasonId != null && !seasonId.isBlank()) {
            evictKey("matchesBySeason", seasonId);
        }
    }

    public void evictLeagueMatchNumbers(String leagueId) {
        if (leagueId != null && !leagueId.isBlank()) {
            evictKey("leagueMatchNumbers", leagueId);
        }
    }

    public void evictMatchesByLeague(String leagueId) {
        if (leagueId == null || leagueId.isBlank()) {
            return;
        }
        for (Season s : seasonRepository.findByLeagueId(leagueId)) {
            if (s.getId() != null) {
                evictKey("matchesBySeason", s.getId());
            }
        }
    }

    public void evictLiveResponseBySeasonId(String seasonId) {
        if (seasonId == null || seasonId.isBlank()) {
            return;
        }
        seasonRepository.findById(seasonId)
                .map(Season::getLiveCode)
                .filter(code -> code != null && !code.isBlank())
                .ifPresent(code -> {
                    evictKey("seasonByCode", code);
                    evictKey("liveResponse", code);
                });
    }

    private void evictSeasonCachesBySeasonIdAndCode(String seasonId, String seasonCode) {
        if (seasonId != null && !seasonId.isBlank()) {
            evictKey("seasonById", seasonId);
            evictKey("seasonTable", seasonId);
            evictKey("matchesBySeason", seasonId);
        }
        String resolvedCode = seasonCode;
        if ((resolvedCode == null || resolvedCode.isBlank()) && seasonId != null && !seasonId.isBlank()) {
            resolvedCode = seasonRepository.findById(seasonId)
                    .map(Season::getLiveCode)
                    .filter(code -> code != null && !code.isBlank())
                    .orElse(null);
        }
        if (resolvedCode != null && !resolvedCode.isBlank()) {
            evictKey("seasonByCode", resolvedCode);
            evictKey("liveResponse", resolvedCode);
        }
    }

    public void evictAllDomainCaches() {
        for (String name : ALL_DOMAIN_CACHES) {
            clearCache(name);
        }
    }

    private void evictLeagueAggregates(String leagueId) {
        evictStatsForLeague(leagueId);
        evictKey("teamStats", leagueId);
        evictKey("leagueGlobalTable", leagueId);
        evictPlayerProfileStatsForLeague(leagueId);
    }

    private void evictLeagueSeasonsTablesAndLive(String leagueId) {
        for (Season s : seasonRepository.findByLeagueId(leagueId)) {
            if (s.getId() != null) {
                evictKey("seasonTable", s.getId());
                evictKey("matchesBySeason", s.getId());
            }
            if (s.getLiveCode() != null && !s.getLiveCode().isBlank()) {
                evictKey("liveResponse", s.getLiveCode());
            }
        }
    }

    private void evictStatsForLeague(String leagueId) {
        String directPrefix = leagueId + "-";
        String milestonesPrefix = "milestones-v2-" + leagueId + "-";
        evictMatchingKeys("stats", keyStr -> keyStr.startsWith(directPrefix) || keyStr.startsWith(milestonesPrefix));
    }

    private void evictPlayerProfileStatsForLeague(String leagueId) {
        String prefix = leagueId + "-";
        evictMatchingKeys("playerProfileStats", keyStr -> keyStr.startsWith(prefix));
    }

    private void evictPlayerProfileStatsForPlayer(String playerId) {
        String token = "-" + playerId + "-";
        evictMatchingKeys("playerProfileStats", keyStr -> keyStr.contains(token));
    }

    private void evictPlayerCareerStatsForPlayers(Collection<String> playerIds) {
        if (playerIds == null || playerIds.isEmpty()) {
            return;
        }
        Set<String> prefixes = new LinkedHashSet<>();
        for (String pid : playerIds) {
            if (pid != null && !pid.isBlank()) {
                prefixes.add(pid + "-");
            }
        }
        if (prefixes.isEmpty()) {
            return;
        }
        evictMatchingKeys("playerCareerStats", keyStr -> {
            for (String prefix : prefixes) {
                if (keyStr.startsWith(prefix)) {
                    return true;
                }
            }
            return false;
        });
    }

    private void evictPlayerCareerStatsForLeagueIfCached(String leagueId) {
        Cache cache = cacheManager.getCache("playerCareerStats");
        if (cache == null) {
            return;
        }
        if (cache instanceof CaffeineCache caffeineCache && caffeineCache.getNativeCache().asMap().isEmpty()) {
            return;
        }
        Set<String> playerIds = new LinkedHashSet<>();
        leagueRepository.findById(leagueId).ifPresent(l -> playerIds.addAll(l.getRosterPlayerIdsSafe()));
        Query leagueQuery = new Query(Criteria.where("leagueId").is(leagueId));
        playerIds.addAll(mongoTemplate.findDistinct(leagueQuery, "homeSide.players.playerId", Match.class, String.class));
        playerIds.addAll(mongoTemplate.findDistinct(leagueQuery, "awaySide.players.playerId", Match.class, String.class));
        evictPlayerCareerStatsForPlayers(playerIds);
    }

    private void evictMatchingKeys(String cacheName, Predicate<String> keyMatcher) {
        Cache cache = cacheManager.getCache(cacheName);
        if (cache == null) {
            return;
        }
        if (cache instanceof CaffeineCache caffeineCache) {
            List<Object> toEvict = caffeineCache.getNativeCache().asMap().keySet().stream()
                    .filter(k -> k != null && keyMatcher.test(k.toString()))
                    .toList();
            toEvict.forEach(cache::evict);
        } else {
            cache.clear();
        }
    }

    private void evictKey(String cacheName, Object key) {
        if (key == null) {
            return;
        }
        Cache cache = cacheManager.getCache(cacheName);
        if (cache != null) {
            cache.evict(key);
        }
    }

    private void clearCache(String cacheName) {
        Cache cache = cacheManager.getCache(cacheName);
        if (cache != null) {
            cache.clear();
        }
    }
}
