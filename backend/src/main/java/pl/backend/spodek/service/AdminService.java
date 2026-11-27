package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.TeamRepository;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AdminService {

    private final PlayerRepository playerRepository;
    private final TeamRepository teamRepository;
    private final MatchRepository matchRepository;

    @Cacheable(value = "playersCache")
    public Map<String, Player> getPlayersMap() {
        log.debug("⚠️ [CACHE MISS] Pobieram wszystkich GRACZY z MongoDB...");
        return playerRepository.findAll().stream()
                .collect(Collectors.toMap(Player::getId, p -> p));
    }

    @Cacheable(value = "teamsCache")
    public Map<String, Team> getTeamsMap() {
        log.debug("⚠️ [CACHE MISS] Pobieram wszystkie DRUŻYNY z MongoDB...");
        return teamRepository.findAll().stream()
                .collect(Collectors.toMap(Team::getId, t -> t));
    }

    @CacheEvict(value = { "playersCache", "liveResponse", "stats", "teamStats" }, allEntries = true)
    public Player savePlayer(Player player) {
        log.info("🧹 [CACHE EVICT] Zmiana w graczach - czyszczę cache.");
        return playerRepository.save(player);
    }

    @CacheEvict(value = { "teamsCache", "liveResponse", "stats", "teamStats" }, allEntries = true)
    public Team saveTeam(Team team) {
        log.info("🧹 [CACHE EVICT] Zmiana w drużynach - czyszczę cache.");
        return teamRepository.save(team);
    }

    @CacheEvict(value = { "teamsCache", "liveResponse", "stats", "teamStats" }, allEntries = true)
    public void importTeams(List<Team> teams) {
        log.info("🧹 [CACHE EVICT] Import drużyn - czyszczę cache.");
        teams.forEach(t -> teamRepository.findByAssetId(t.getAssetId()).ifPresentOrElse(
                existing -> {
                    existing.setName(t.getName());
                    existing.setAttackRating(t.getAttackRating());
                    existing.setMidfieldRating(t.getMidfieldRating());
                    existing.setDefenseRating(t.getDefenseRating());
                    existing.setOverallRating(t.getOverallRating());
                    teamRepository.save(existing);
                },
                () -> teamRepository.save(t)
        ));
    }

    @CacheEvict(value = { "playersCache", "liveResponse", "stats", "teamStats" }, allEntries = true)
    public void deletePlayer(String id) {
        long playerMatches = matchRepository.countByPlayerInvolvement(id);

        if (playerMatches > 0) {
            throw new IllegalStateException("Nie można usunąć gracza, ponieważ jest przypisany do rozegranych meczów!");
        }

        playerRepository.deleteById(id);
    }
}
