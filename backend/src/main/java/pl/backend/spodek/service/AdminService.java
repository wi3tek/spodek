package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.RestDtos;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.model.TeamType;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.TeamRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.InputSanitizer;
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

    @CacheEvict(value = { "playersCache", "liveResponse", "stats", "teamStats", "playerProfileStats" }, allEntries = true)
    public Player savePlayer(Player player) {
        AppUser currentUser = accessService.getCurrentUser();
        boolean isAdmin = accessService.isAdmin(currentUser);

        String targetLeagueId = (player.getLeagueId() != null && !player.getLeagueId().isBlank())
                ? player.getLeagueId().trim()
                : null;
        String cleanName = InputSanitizer.trimBounded(player.getName(), "Imię gracza", 80, true);
        String cleanAlias = InputSanitizer.trimBounded(player.getAlias(), "Ksywka gracza", 40, true);
        String cleanImageUrl = InputSanitizer.normalizeHttpUrl(player.getImageUrl(), "URL avatara gracza", 1024);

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
            assertAliasUniqueInLeague(effectiveLeagueId, cleanAlias, existing.getId());

            existing.setName(cleanName);
            existing.setAlias(cleanAlias);
            existing.setImageUrl(cleanImageUrl);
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

        player.setName(cleanName);
        player.setAlias(cleanAlias);
        player.setImageUrl(cleanImageUrl);
        player.setLeagueId(targetLeagueId);
        player.setUserId(null);
        assertAliasUniqueInLeague(targetLeagueId, cleanAlias, null);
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
        return normalizeAndSaveTeam(team);
    }

    private Team normalizeAndSaveTeam(Team team) {
        String cleanName = InputSanitizer.trimBounded(team.getName(), "Nazwa drużyny", 80, true);
        TeamType effectiveType = TeamType.fromCode(team.getType());

        // W MongoDB indeks sparse unique na assetId pomija wyłącznie null (nie 0)
        if (team.getAssetId() != null && team.getAssetId() <= 0) {
            team.setAssetId(null);
        }
        team.setName(cleanName);
        team.setNamePl(InputSanitizer.trimBounded(
                team.getNamePl() != null && !team.getNamePl().isBlank() ? team.getNamePl() : cleanName,
                "Polska nazwa drużyny", 80, false));
        team.setNameEn(InputSanitizer.trimBounded(
                team.getNameEn() != null && !team.getNameEn().isBlank() ? team.getNameEn() : cleanName,
                "Angielska nazwa drużyny", 80, false));
        team.setAlias(InputSanitizer.trimBounded(team.getAlias(), "Alias drużyny", 50, false));
        team.setType(effectiveType.getCode());
        team.setCountry(effectiveType.isNationalTeam()
                ? null
                : InputSanitizer.trimBounded(team.getCountry(), "Kraj klubu", 80, false));
        team.setLogoUrl(InputSanitizer.normalizeHttpUrl(team.getLogoUrl(), "URL logo drużyny", 1024));
        team.setPrimaryColor(InputSanitizer.normalizeHexColor(team.getPrimaryColor()));
        team.setSecondaryColor(InputSanitizer.normalizeHexColor(team.getSecondaryColor()));
        team.setTertiaryColor(InputSanitizer.normalizeHexColor(team.getTertiaryColor()));
        team.setQuaternaryColor(InputSanitizer.normalizeHexColor(team.getQuaternaryColor()));
        team.setQuinaryColor(InputSanitizer.normalizeHexColor(team.getQuinaryColor()));
        team.setTopElementColor(InputSanitizer.normalizeHexColor(team.getTopElementColor()));
        team.setCenterElementColor(InputSanitizer.normalizeHexColor(team.getCenterElementColor()));
        log.info("🧹 [CACHE EVICT] Zmiana w drużynach - czyszczę cache.");
        return teamRepository.save(team);
    }

    @CacheEvict(value = { "teamsCache", "liveResponse", "stats", "teamStats" }, allEntries = true)
    public Team quickCreateTeamForLeague(String leagueId, RestDtos.QuickTeamCreateRequest request) {
        accessService.assertCanManageLeague(leagueId);
        String cleanName = InputSanitizer.trimBounded(request.name(), "Nazwa drużyny", 80, true);

        boolean duplicateExists = getTeamsMap().values().stream().anyMatch(existing ->
                cleanName.equalsIgnoreCase(existing.getName())
                        || cleanName.equalsIgnoreCase(existing.getNamePl())
                        || cleanName.equalsIgnoreCase(existing.getNameEn())
        );
        if (duplicateExists) {
            throw new IllegalStateException("Drużyna o nazwie '" + cleanName + "' już znajduje się w bazie.");
        }

        RatingBounds bounds = resolveTeamRatingBounds();
        int attackScale = request.attackScale() != null ? request.attackScale() : 5;
        int midfieldScale = request.midfieldScale() != null ? request.midfieldScale() : 5;
        int defenseScale = request.defenseScale() != null ? request.defenseScale() : 5;
        int attack = scaleSliderToRating(attackScale, bounds.minAttack(), bounds.maxAttack());
        int midfield = scaleSliderToRating(midfieldScale, bounds.minMidfield(), bounds.maxMidfield());
        int defense = scaleSliderToRating(defenseScale, bounds.minDefense(), bounds.maxDefense());
        int overall = Math.clamp(Math.round((attack + midfield + defense) / 3.0f), bounds.minOverall(), bounds.maxOverall());

        TeamType effectiveType = TeamType.fromCode(request.type());
        Team team = new Team();
        team.setAssetId(null);
        team.setName(cleanName);
        team.setNamePl(cleanName);
        team.setNameEn(cleanName);
        team.setType(effectiveType.getCode());
        team.setCountry(effectiveType.isNationalTeam()
                ? null
                : InputSanitizer.trimBounded(request.country(), "Kraj klubu", 80, false));
        team.setLogoUrl(InputSanitizer.normalizeHttpUrl(request.logoUrl(), "URL logo drużyny", 1024));
        team.setAttackRating(attack);
        team.setMidfieldRating(midfield);
        team.setDefenseRating(defense);
        team.setOverallRating(overall);

        return normalizeAndSaveTeam(team);
    }

    private RatingBounds resolveTeamRatingBounds() {
        List<Team> teams = getTeamsMap().values().stream()
                .filter(t -> t.getName() != null && !t.getName().toLowerCase().contains("nieznan"))
                .filter(t -> t.getOverallRating() != null && t.getOverallRating() > 0)
                .toList();
        if (teams.isEmpty()) {
            return new RatingBounds(55, 90, 55, 90, 55, 90, 55, 90);
        }
        int minAtt = teams.stream().map(Team::getAttackRating).filter(v -> v != null && v > 0).min(Integer::compareTo).orElse(55);
        int maxAtt = teams.stream().map(Team::getAttackRating).filter(v -> v != null && v > 0).max(Integer::compareTo).orElse(90);
        int minMid = teams.stream().map(Team::getMidfieldRating).filter(v -> v != null && v > 0).min(Integer::compareTo).orElse(55);
        int maxMid = teams.stream().map(Team::getMidfieldRating).filter(v -> v != null && v > 0).max(Integer::compareTo).orElse(90);
        int minDef = teams.stream().map(Team::getDefenseRating).filter(v -> v != null && v > 0).min(Integer::compareTo).orElse(55);
        int maxDef = teams.stream().map(Team::getDefenseRating).filter(v -> v != null && v > 0).max(Integer::compareTo).orElse(90);
        int minOvr = teams.stream().map(Team::getOverallRating).filter(v -> v != null && v > 0).min(Integer::compareTo).orElse(55);
        int maxOvr = teams.stream().map(Team::getOverallRating).filter(v -> v != null && v > 0).max(Integer::compareTo).orElse(90);
        return new RatingBounds(
                Math.max(50, minAtt), Math.min(95, Math.max(minAtt + 10, maxAtt)),
                Math.max(50, minMid), Math.min(95, Math.max(minMid + 10, maxMid)),
                Math.max(50, minDef), Math.min(95, Math.max(minDef + 10, maxDef)),
                Math.max(50, minOvr), Math.min(95, Math.max(minOvr + 10, maxOvr))
        );
    }

    private int scaleSliderToRating(int scale1To10, int minRating, int maxRating) {
        int bounded = Math.clamp(scale1To10, 1, 10);
        double ratio = (bounded - 1) / 9.0;
        return (int) Math.round(minRating + ratio * (maxRating - minRating));
    }

    private record RatingBounds(
            int minAttack, int maxAttack,
            int minMidfield, int maxMidfield,
            int minDefense, int maxDefense,
            int minOverall, int maxOverall
    ) {}

    @CacheEvict(value = { "teamsCache", "liveResponse", "stats", "teamStats" }, allEntries = true)
    public void importTeams(List<Team> teams) {
        log.info("🧹 [CACHE EVICT] Import drużyn - czyszczę cache.");
        teams.forEach(t -> {
            if (t.getAssetId() != null && t.getAssetId() > 0) {
                teamRepository.findByAssetId(t.getAssetId()).ifPresentOrElse(
                        existing -> {
                            existing.setName(t.getName());
                            existing.setAttackRating(t.getAttackRating());
                            existing.setMidfieldRating(t.getMidfieldRating());
                            existing.setDefenseRating(t.getDefenseRating());
                            existing.setOverallRating(t.getOverallRating());
                            normalizeAndSaveTeam(existing);
                        },
                        () -> normalizeAndSaveTeam(t)
                );
            } else {
                t.setAssetId(null);
                if (t.getOverallRating() == null) t.setOverallRating(75);
                if (t.getAttackRating() == null) t.setAttackRating(75);
                if (t.getMidfieldRating() == null) t.setMidfieldRating(75);
                if (t.getDefenseRating() == null) t.setDefenseRating(75);
                normalizeAndSaveTeam(t);
            }
        });
    }

    @CacheEvict(value = { "playersCache", "liveResponse", "stats", "teamStats", "playerProfileStats" }, allEntries = true)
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
