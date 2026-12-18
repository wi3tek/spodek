package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.LeagueTeamAlias;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.LeagueTeamAliasRepository;
import pl.backend.spodek.repository.TeamRepository;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.HashMap;
import java.util.Map;
import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
public class LeagueTeamAliasService {

    private final LeagueTeamAliasRepository aliasRepository;
    private final TeamRepository teamRepository;
    private final LeagueAccessService accessService;
    private final CacheEvictionService cacheEvictionService;

    @Cacheable(value = "leagueTeamAliases", key = "#leagueId")
    public Map<String, String> getAliasMap(String leagueId) {
        if (leagueId == null || leagueId.isBlank()) {
            return Map.of();
        }
        Map<String, String> result = new HashMap<>();
        for (LeagueTeamAlias entry : aliasRepository.findByLeagueId(leagueId)) {
            if (entry.getTeamId() != null && entry.getAlias() != null && !entry.getAlias().isBlank()) {
                result.put(entry.getTeamId(), entry.getAlias());
            }
        }
        return result;
    }

    @Caching(evict = {
            @CacheEvict(value = "leagueTeamAliases", key = "#leagueId"),
            @CacheEvict(value = "teamStats", key = "#leagueId"),
            @CacheEvict(value = { "liveResponse", "stats" }, allEntries = true)
    })
    public Map<String, String> setTeamAlias(String leagueId, String teamId, String rawAlias) {
        accessService.assertCanManageLeague(leagueId);
        if (!teamRepository.existsById(teamId)) {
            throw new NoSuchElementException("Drużyna nie istnieje: " + teamId);
        }

        String sanitized = InputSanitizer.trimBounded(rawAlias, "Alias drużyny", 50, false);
        if (sanitized == null || sanitized.isBlank()) {
            aliasRepository.deleteByLeagueIdAndTeamId(leagueId, teamId);
        } else {
            LeagueTeamAlias entity = aliasRepository.findByLeagueIdAndTeamId(leagueId, teamId)
                    .orElseGet(() -> LeagueTeamAlias.builder()
                            .leagueId(leagueId)
                            .teamId(teamId)
                            .build());
            entity.setAlias(sanitized);
            aliasRepository.save(entity);
        }

        if (cacheEvictionService != null) {
            cacheEvictionService.evictMatchesByLeague(leagueId);
        }
        return reloadMapFresh(leagueId);
    }

    public static String resolveDisplayName(Team team, Map<String, String> leagueAliases) {
        if (team == null) {
            return "Nieznana";
        }
        if (leagueAliases != null) {
            String leagueAlias = leagueAliases.get(team.getId());
            if (leagueAlias != null && !leagueAlias.isBlank()) {
                return leagueAlias;
            }
        }
        if (team.getAlias() != null && !team.getAlias().isBlank()) {
            return team.getAlias();
        }
        if (team.getNamePl() != null && !team.getNamePl().isBlank()) {
            return team.getNamePl();
        }
        return team.getName() != null ? team.getName() : "Nieznana";
    }

    private Map<String, String> reloadMapFresh(String leagueId) {
        Map<String, String> result = new HashMap<>();
        for (LeagueTeamAlias entry : aliasRepository.findByLeagueId(leagueId)) {
            if (entry.getTeamId() != null && entry.getAlias() != null && !entry.getAlias().isBlank()) {
                result.put(entry.getTeamId(), entry.getAlias());
            }
        }
        return result;
    }
}
