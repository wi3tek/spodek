package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.TeamRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AdminService {

    private final PlayerRepository playerRepository;
    private final TeamRepository teamRepository;
    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final UserRepository userRepository;
    private final LeagueAccessService accessService;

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

    public List<Player> getPlayersForScope(String leagueId) {
        AppUser currentUser = accessService.getCurrentUser();
        boolean isAdmin = accessService.isAdmin(currentUser);

        if (leagueId != null && !leagueId.isBlank()) {
            League league = accessService.assertCanViewLeague(leagueId);
            boolean includeLegacy = isAdmin || isAdminOwnedLeague(league);
            return getPlayersMap().values().stream()
                    .filter(p -> leagueId.equals(p.getLeagueId())
                            || (includeLegacy && (p.getLeagueId() == null || p.getLeagueId().isBlank())))
                    .toList();
        }

        if (isAdmin) {
            return getPlayersMap().values().stream().toList();
        }

        Set<String> ownedLeagueIds = leagueRepository.findByOwnerId(currentUser.getId()).stream()
                .map(League::getId)
                .collect(Collectors.toSet());
        return getPlayersMap().values().stream()
                .filter(p -> p.getLeagueId() != null && ownedLeagueIds.contains(p.getLeagueId()))
                .toList();
    }

    private boolean isAdminOwnedLeague(League league) {
        if (league.getOwnerId() == null || league.getOwnerId().isBlank()) return true;
        return userRepository.findById(league.getOwnerId())
                .map(owner -> AppUser.ROLE_ADMIN.equals(owner.getEffectiveRole()))
                .orElse(false);
    }

    @CacheEvict(value = { "playersCache", "liveResponse", "stats", "teamStats" }, allEntries = true)
    public Player savePlayer(Player player) {
        AppUser currentUser = accessService.getCurrentUser();
        boolean isAdmin = accessService.isAdmin(currentUser);

        String targetLeagueId = (player.getLeagueId() != null && !player.getLeagueId().isBlank())
                ? player.getLeagueId().trim()
                : null;

        if (player.getId() != null && !player.getId().isBlank()) {
            Player existing = playerRepository.findById(player.getId())
                    .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

            if (!isAdmin) {
                if (existing.getLeagueId() == null) {
                    throw new AccessDeniedException("Tylko administrator może edytować graczy globalnych");
                }
                accessService.assertCanManageLeague(existing.getLeagueId());
            }

            String effectiveLeagueId = isAdmin ? targetLeagueId : existing.getLeagueId();
            assertAliasUniqueInLeague(effectiveLeagueId, player.getAlias(), existing.getId());

            existing.setName(player.getName());
            existing.setAlias(player.getAlias());
            existing.setImageUrl(player.getImageUrl());
            if (isAdmin) {
                existing.setLeagueId(targetLeagueId);
            }
            return playerRepository.save(existing);
        }

        if (!isAdmin) {
            if (targetLeagueId == null) {
                throw new AccessDeniedException("Wybierz ligę, do której chcesz dodać gracza");
            }
            accessService.assertCanManageLeague(targetLeagueId);
        }

        player.setLeagueId(targetLeagueId);
        player.setUserId(null);
        assertAliasUniqueInLeague(targetLeagueId, player.getAlias(), null);
        log.info("🧹 [CACHE EVICT] Zmiana w graczach - czyszczę cache.");
        return playerRepository.save(player);
    }

    private void assertAliasUniqueInLeague(String leagueId, String alias, String excludeId) {
        if (alias == null || alias.isBlank()) {
            throw new IllegalArgumentException("Ksywka gracza jest wymagana");
        }
        playerRepository.findByLeagueIdAndAliasIgnoreCase(leagueId, alias.trim())
                .filter(existing -> excludeId == null || !existing.getId().equals(excludeId))
                .ifPresent(existing -> {
                    throw new IllegalStateException("Gracz o ksywce '" + alias + "' już istnieje w tej lidze.");
                });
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
        Player existing = playerRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

        AppUser currentUser = accessService.getCurrentUser();
        if (!accessService.isAdmin(currentUser)) {
            if (existing.getLeagueId() == null) {
                throw new AccessDeniedException("Tylko administrator może usunąć globalnego gracza");
            }
            accessService.assertCanManageLeague(existing.getLeagueId());
        }

        long playerMatches = matchRepository.countByPlayerInvolvement(id);
        if (playerMatches > 0) {
            throw new IllegalStateException("Nie można usunąć gracza, ponieważ jest przypisany do rozegranych meczów!");
        }

        playerRepository.deleteById(id);
    }
}
