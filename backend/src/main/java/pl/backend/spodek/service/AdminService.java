package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.RestDtos;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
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
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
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
    private final MongoTemplate mongoTemplate;
    private final GuestManagementService guestManagementService;
    private final AliasPolicyService aliasPolicyService;
    private final LeaguePlayerAliasService leaguePlayerAliasService;
    private final PlayerLinkService playerLinkService;
    private final CacheEvictionService cacheEvictionService;

    @Cacheable(value = "playersCache")
    public Map<String, Player> getPlayersMap() {
        log.debug("⚠️ [CACHE MISS] Pobieram wszystkich GRACZY z MongoDB...");
        return playerRepository.findAll().stream()
                .collect(Collectors.toMap(Player::getId, p -> p));
    }

    /** Mapa graczy z efektywnymi nazwami w danej lidze (leagueAlias nadpisuje globalny alias). */
    public Map<String, Player> getPlayersMapForLeague(String leagueId) {
        Map<String, Player> all = getPlayersMap();
        if (leagueId == null || leagueId.isBlank()) {
            return all;
        }
        return LeaguePlayerAliasService.applyTo(leaguePlayerAliasService.getAliases(leagueId), all);
    }

    @Cacheable(value = "teamsCache")
    public Map<String, Team> getTeamsMap() {
        log.debug("⚠️ [CACHE MISS] Pobieram wszystkie DRUŻYNY z MongoDB...");
        return teamRepository.findAll().stream()
                .collect(Collectors.toMap(Team::getId, t -> t));
    }

    public List<Team> getAllTeamsSorted() {
        return getTeamsMap().values().stream()
                .sorted(Comparator.comparing(Team::getOverallRating, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    public List<Player> getPlayersForScope(String leagueId) {
        AppUser currentUser = accessService.getCurrentUser();
        return resolveScopedPlayers(currentUser, leagueId).players();
    }

    public List<RestDtos.PlayerResponse> getScopedPlayerResponses(String leagueId, RestEntityMapper mapper) {
        AppUser currentUser = accessService.getCurrentUser();
        ScopedPlayersResult scoped = resolveScopedPlayers(currentUser, leagueId);

        boolean canIncludeUserIdForMatchValidation = scoped.isAdmin() || scoped.canManageScopedLeague();
        String currentUserId = currentUser.getId();

        Collection<Player> players = scoped.players();
        Set<String> managerIds = players.stream()
                .map(Player::getManagedByUserId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        Map<String, String> managerAliases = managerIds.isEmpty()
                ? Map.of()
                : userRepository.findAllById(managerIds).stream()
                        .collect(Collectors.toMap(AppUser::getId, AppUser::getName, (a, b) -> a));

        return players.stream()
                .map(p -> toPlayerResponse(p, mapper, currentUserId, canIncludeUserIdForMatchValidation, managerAliases))
                .toList();
    }

    private ScopedPlayersResult resolveScopedPlayers(AppUser currentUser, String leagueId) {
        boolean isAdmin = accessService.isAdmin(currentUser);
        String currentUserId = currentUser.getId();

        if (leagueId != null && !leagueId.isBlank()) {
            League league = accessService.assertCanViewLeague(currentUser, leagueId);
            boolean canManage = accessService.canManageLeague(currentUser, league);

            Set<String> leaguePlayerIds = new LinkedHashSet<>(league.getRosterPlayerIdsSafe());
            leaguePlayerIds.addAll(findLeagueMatchPlayerIds(leagueId));

            List<Player> scoped = getPlayersMapForLeague(leagueId).values().stream()
                    .filter(p -> leaguePlayerIds.contains(p.getId())
                            || (currentUserId != null && currentUserId.equals(p.getUserId()))
                            || (currentUserId != null && currentUserId.equals(p.getManagedByUserId())))
                    .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                    .toList();
            return new ScopedPlayersResult(scoped, isAdmin, canManage);
        }

        if (!isAdmin && !accessService.canPlayOrOrganize(currentUser)) {
            throw new AccessDeniedException("Brak uprawnień do przeglądania bazy graczy");
        }

        List<Player> scoped = getPlayersMap().values().stream()
                .filter(p -> isAdmin
                        || (currentUserId != null && currentUserId.equals(p.getUserId()))
                        || (currentUserId != null && currentUserId.equals(p.getManagedByUserId())))
                .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                .toList();
        return new ScopedPlayersResult(scoped, isAdmin, false);
    }

    private Set<String> findLeagueMatchPlayerIds(String leagueId) {
        Query q = new Query(Criteria.where("leagueId").is(leagueId));
        q.fields().include("homeSide.players.playerId").include("awaySide.players.playerId");
        Set<String> ids = new LinkedHashSet<>();
        for (Match m : mongoTemplate.find(q, Match.class)) {
            if (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null) {
                m.getHomeSide().getPlayers().forEach(ps -> {
                    if (ps.getPlayerId() != null) ids.add(ps.getPlayerId());
                });
            }
            if (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null) {
                m.getAwaySide().getPlayers().forEach(ps -> {
                    if (ps.getPlayerId() != null) ids.add(ps.getPlayerId());
                });
            }
        }
        return ids;
    }

    private record ScopedPlayersResult(List<Player> players, boolean isAdmin, boolean canManageScopedLeague) {}

    public RestDtos.PlayerResponse toPlayerResponse(Player player, RestEntityMapper mapper) {
        AppUser currentUser = accessService.getCurrentUser();
        boolean isAdmin = accessService.isAdmin(currentUser);
        String currentUserId = currentUser.getId();
        Map<String, String> managerAliases = (player.getManagedByUserId() != null && !player.getManagedByUserId().isBlank())
                ? userRepository.findById(player.getManagedByUserId())
                        .map(u -> Map.of(u.getId(), Objects.toString(u.getName(), "")))
                        .orElse(Map.of())
                : Map.of();
        return toPlayerResponse(player, mapper, currentUserId, isAdmin, managerAliases);
    }

    private RestDtos.PlayerResponse toPlayerResponse(
            Player player,
            RestEntityMapper mapper,
            String currentUserId,
            boolean exposeUserIdForValidation,
            Map<String, String> managerAliases
    ) {
        RestDtos.PlayerResponse base = mapper.toPlayerResponse(player);
        boolean isOwnPlayer = currentUserId != null && currentUserId.equals(player.getUserId());
        boolean exposeUserId = exposeUserIdForValidation || isOwnPlayer;
        String managerId = player.getManagedByUserId();
        boolean exposeManagerId = exposeUserIdForValidation
                || (currentUserId != null && currentUserId.equals(managerId));
        String managedByAlias = (managerId != null && !managerId.isBlank()) ? managerAliases.get(managerId) : null;
        return new RestDtos.PlayerResponse(
                base.id(),
                base.alias(),
                base.imageUrl(),
                base.leagueId(),
                exposeUserId ? base.userId() : null,
                base.verifiedAccount(),
                exposeManagerId ? managerId : null,
                managedByAlias,
                base.inheritedGuest(),
                base.createdAt(),
                base.updatedAt()
        );
    }

    public Player savePlayer(Player player) {
        AppUser currentUser = accessService.getCurrentUser();

        String cleanAlias = InputSanitizer.trimBounded(player.getAlias(), "Ksywka gracza", AliasPolicyService.MAX_ALIAS_LENGTH, true);
        String cleanImageUrl = InputSanitizer.normalizeHttpUrl(player.getImageUrl(), "URL avatara gracza", 1024);

        if (player.getId() != null && !player.getId().isBlank()) {
            Player existing = playerRepository.findById(player.getId())
                    .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

            assertCanModifyPlayer(currentUser, existing, "Brak uprawnień do edycji tego gracza");

            Player saved;
            if (existing.getUserId() != null && !existing.getUserId().isBlank()) {
                AppUser owner = existing.getUserId().equals(currentUser.getId())
                        ? currentUser
                        : userRepository.findById(existing.getUserId())
                                .orElseThrow(() -> new NoSuchElementException("Konto gracza nie istnieje"));
                existing.setImageUrl(cleanImageUrl);
                existing.setLeagueId(null);
                saved = aliasPolicyService.changeGlobalAlias(owner, existing, cleanAlias);
            } else {
                assertAliasUnique(cleanAlias, existing);
                existing.setAlias(cleanAlias);
                existing.syncAliasNormalized();
                existing.setImageUrl(cleanImageUrl);
                existing.setLeagueId(null);
                saved = playerRepository.save(existing);
            }
            if (cacheEvictionService != null) {
                cacheEvictionService.evictForPlayer(saved.getId(), List.of());
            }
            return saved;
        }

        if (!canCreateGuestPlayer(currentUser)) {
            throw new AccessDeniedException("Tylko administrator, właściciel ligi lub edytor sezonu może dodawać gości kanapowych");
        }

        String rosterLeagueId = player.getLeagueId();
        League targetRosterLeague = null;
        if (rosterLeagueId != null && !rosterLeagueId.isBlank()) {
            targetRosterLeague = leagueRepository.findById(rosterLeagueId).orElse(null);
            if (targetRosterLeague != null
                    && (accessService.canManageLeague(currentUser, targetRosterLeague)
                            || accessService.getEditorLeagueIds(currentUser.getId()).contains(rosterLeagueId))) {
                accessService.assertNewRosterAddition(targetRosterLeague, currentUser);
            } else {
                targetRosterLeague = null;
            }
        }

        player.setAlias(cleanAlias);
        player.syncAliasNormalized();
        player.setImageUrl(cleanImageUrl);
        player.setLeagueId(null);
        player.setUserId(null);
        player.setPreviousUserId(null);
        player.setPreviousManagedByUserId(null);
        player.setClaimedAt(null);
        player.setInheritedGuest(false);
        player.setUnlinkedAt(null);
        guestManagementService.assertCanManageMore(currentUser);
        player.setManagedByUserId(currentUser.getId());
        assertAliasUnique(cleanAlias, player);
        if (targetRosterLeague != null) {
            leaguePlayerAliasService.assertAliasAvailableInLeague(targetRosterLeague.getId(), null, cleanAlias);
        }
        Player saved = playerRepository.save(player);
        if (targetRosterLeague != null && targetRosterLeague.getRosterPlayerIdsSafe().add(saved.getId())) {
            leagueRepository.save(targetRosterLeague);
        }
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForNewPlayer(targetRosterLeague != null ? targetRosterLeague.getId() : null);
        }
        return saved;
    }

    private boolean canCreateGuestPlayer(AppUser currentUser) {
        if (accessService.isAdmin(currentUser)) {
            return true;
        }
        return leagueRepository.countByOwnerId(currentUser.getId()) > 0
                || !accessService.getEditorLeagueIds(currentUser.getId()).isEmpty();
    }

    private void assertCanModifyPlayer(AppUser currentUser, Player existing, String deniedMessage) {
        if (accessService.isAdmin(currentUser)) {
            return;
        }
        if (existing.getUserId() != null) {
            if (existing.getUserId().equals(currentUser.getId())) {
                return;
            }
            throw new AccessDeniedException(deniedMessage);
        }
        if (canManageUnlinkedGuest(currentUser, existing)) {
            return;
        }
        throw new AccessDeniedException(deniedMessage);
    }

    private boolean canManageUnlinkedGuest(AppUser currentUser, Player existing) {
        if (currentUser.getId().equals(existing.getManagedByUserId())) {
            return true;
        }
        if (existing.getManagedByUserId() != null && !existing.getManagedByUserId().isBlank()) {
            return false;
        }
        // Legacy: gość bez opiekuna - twórca lub właściciel ligi, w której grał
        if (currentUser.getId().equals(existing.getCreatedBy())) {
            return true;
        }
        Set<String> guestLeagueIds = matchRepository.findByPlayerInvolvement(existing.getId()).stream()
                .map(Match::getLeagueId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        if (guestLeagueIds.isEmpty()) {
            return false;
        }
        return leagueRepository.findByOwnerId(currentUser.getId()).stream()
                .map(League::getId)
                .anyMatch(guestLeagueIds::contains);
    }

    /**
     * Gracz podpięty do konta: alias unikalny globalnie wśród podpiętych.
     * Gość: unikalny tylko w obrębie jednego opiekuna (managedByUserId).
     */
    public void assertAliasUnique(String alias, Player candidate) {
        if (alias == null || alias.isBlank()) {
            throw new IllegalArgumentException("Alias gracza jest wymagany");
        }
        String normalized = Player.normalizeAlias(alias);
        boolean linked = candidate.getUserId() != null && !candidate.getUserId().isBlank();
        String managerId = candidate.getManagedByUserId() == null || candidate.getManagedByUserId().isBlank()
                ? null : candidate.getManagedByUserId();

        if (!linked && managerId != null) {
            boolean matchesManagerAccount = userRepository.findById(managerId)
                    .map(AppUser::getName)
                    .map(Player::normalizeAlias)
                    .map(normalized::equals)
                    .orElse(false);
            boolean matchesManagerPlayer = playerRepository.findFirstByUserId(managerId)
                    .map(Player::getAlias)
                    .map(Player::normalizeAlias)
                    .map(normalized::equals)
                    .orElse(false);
            if (matchesManagerAccount || matchesManagerPlayer) {
                throw new IllegalStateException("Nie możesz utworzyć gościa o takiej samej nazwie jak Twoje konto ('" + alias.trim() + "').");
            }
        }

        List<Player> sameAlias = linked
                ? playerRepository.findByAliasNormalizedAndUserIdIsNotNull(normalized)
                : managerId != null
                    ? playerRepository.findByAliasNormalizedAndManagedByUserId(normalized, managerId)
                    : playerRepository.findByAliasNormalized(normalized).stream()
                        .filter(p -> p.getManagedByUserId() == null)
                        .toList();

        boolean taken = sameAlias.stream()
                .filter(p -> linked || p.getUserId() == null)
                .anyMatch(p -> candidate.getId() == null || !p.getId().equals(candidate.getId()));
        if (taken) {
            throw new IllegalStateException(linked
                    ? "Gracz o ksywce '" + alias.trim() + "' już istnieje w systemie."
                    : "Masz już gościa o ksywce '" + alias.trim() + "'.");
        }
    }

    public Team saveTeam(Team team) {
        boolean isUpdate = team.getId() != null && !team.getId().isBlank();
        Team saved = normalizeAndSaveTeam(team);
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForTeams(isUpdate && saved.getId() != null ? List.of(saved.getId()) : List.of());
        }
        return saved;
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
        TeamCountryCatalog.syncTeamCountries(team, effectiveType);
        team.setLogoUrl(InputSanitizer.normalizeHttpUrl(team.getLogoUrl(), "URL logo drużyny", 1024));
        team.setPrimaryColor(InputSanitizer.normalizeHexColor(team.getPrimaryColor()));
        team.setSecondaryColor(InputSanitizer.normalizeHexColor(team.getSecondaryColor()));
        team.setTertiaryColor(InputSanitizer.normalizeHexColor(team.getTertiaryColor()));
        team.setQuaternaryColor(InputSanitizer.normalizeHexColor(team.getQuaternaryColor()));
        team.setQuinaryColor(InputSanitizer.normalizeHexColor(team.getQuinaryColor()));
        team.setTopElementColor(InputSanitizer.normalizeHexColor(team.getTopElementColor()));
        team.setCenterElementColor(InputSanitizer.normalizeHexColor(team.getCenterElementColor()));
        team.setShapeType(normalizeEnumToken(team.getShapeType(), "Kształt tarczy", 32));
        team.setPatternType(normalizeEnumToken(team.getPatternType(), "Wzór tarczy", 32));
        team.setTopElement(normalizeEnumToken(team.getTopElement(), "Zwieńczenie herbu", 32));
        team.setCenterElement(normalizeEnumToken(team.getCenterElement(), "Element centralny herbu", 32));
        team.setCenterText(normalizeEnumToken(team.getCenterText(), "Tekst w środku herbu", 3));
        team.setBorderStyle(normalizeEnumToken(team.getBorderStyle(), "Styl obramowania", 20));
        if (team.getShieldVersion() != null) {
            team.setShieldVersion(Math.clamp(team.getShieldVersion(), 1, 10));
        }
        log.info("🧹 [CACHE EVICT] Zmiana w drużynach - czyszczę cache.");
        return teamRepository.save(team);
    }

    private String normalizeEnumToken(String raw, String fieldLabel, int maxLength) {
        String trimmed = InputSanitizer.trimBounded(raw, fieldLabel, maxLength, false);
        return trimmed != null ? trimmed.toUpperCase(Locale.ROOT) : null;
    }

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
        team.setCountry(request.country());
        team.setCountryEn(request.countryEn());
        team.setCountryPl(request.countryPl());
        team.setContinent(request.continent());
        team.setLogoUrl(InputSanitizer.normalizeHttpUrl(request.logoUrl(), "URL logo drużyny", 1024));
        team.setAttackRating(attack);
        team.setMidfieldRating(midfield);
        team.setDefenseRating(defense);
        team.setOverallRating(overall);

        Team saved = normalizeAndSaveTeam(team);
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForTeams(List.of());
        }
        return saved;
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

    public void importTeams(List<Team> teams) {
        if (teams == null || teams.isEmpty()) {
            return;
        }
        Set<Integer> assetIds = teams.stream()
                .map(Team::getAssetId)
                .filter(id -> id != null && id > 0)
                .collect(Collectors.toSet());
        Map<Integer, Team> existingByAssetId = assetIds.isEmpty()
                ? Map.of()
                : teamRepository.findByAssetIdIn(assetIds).stream()
                        .filter(t -> t.getAssetId() != null)
                        .collect(Collectors.toMap(Team::getAssetId, t -> t, (a, b) -> a));

        Set<String> updatedTeamIds = new LinkedHashSet<>();
        teams.forEach(t -> {
            if (t.getAssetId() != null && t.getAssetId() > 0) {
                Team existing = existingByAssetId.get(t.getAssetId());
                if (existing != null) {
                    existing.setName(t.getName());
                    existing.setAttackRating(t.getAttackRating());
                    existing.setMidfieldRating(t.getMidfieldRating());
                    existing.setDefenseRating(t.getDefenseRating());
                    existing.setOverallRating(t.getOverallRating());
                    if (t.getContinent() != null) {
                        existing.setContinent(t.getContinent());
                    }
                    Team saved = normalizeAndSaveTeam(existing);
                    if (saved.getId() != null) {
                        updatedTeamIds.add(saved.getId());
                    }
                } else {
                    existingByAssetId.put(t.getAssetId(), normalizeAndSaveTeam(t));
                }
            } else {
                t.setAssetId(null);
                if (t.getOverallRating() == null) t.setOverallRating(75);
                if (t.getAttackRating() == null) t.setAttackRating(75);
                if (t.getMidfieldRating() == null) t.setMidfieldRating(75);
                if (t.getDefenseRating() == null) t.setDefenseRating(75);
                normalizeAndSaveTeam(t);
            }
        });
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForTeams(updatedTeamIds);
        }
    }

    public void deletePlayer(String id) {
        Player existing = playerRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

        AppUser currentUser = accessService.getCurrentUser();
        assertCanModifyPlayer(currentUser, existing, "Brak uprawnień do usunięcia tego gracza");

        if (existing.getUserId() != null && !existing.getUserId().isBlank()) {
            String previous = existing.getPreviousManagedByUserId();
            String managerId = previous != null && !previous.isBlank() && !previous.equals(existing.getUserId())
                    ? previous
                    : playerLinkService.resolveFallbackManager(id, existing.getUserId());
            playerLinkService.unlinkToInheritedGuest(existing, managerId);
            if (cacheEvictionService != null) {
                cacheEvictionService.evictForPlayer(id, List.of());
            }
            return;
        }

        long playerMatches = matchRepository.countByPlayerInvolvement(id);
        if (playerMatches > 0) {
            throw new IllegalStateException("Gracz ma rozegrane mecze — profil pozostaje w bazie dla spójności statystyk.");
        }

        List<String> rosterLeagueIds = mongoTemplate.find(new Query(Criteria.where("rosterPlayerIds").is(id)), League.class)
                .stream()
                .map(League::getId)
                .filter(Objects::nonNull)
                .toList();

        mongoTemplate.updateMulti(
                new Query(Criteria.where("presentPlayerIds").is(id)),
                new Update().pull("presentPlayerIds", id),
                Matchweek.class
        );
        mongoTemplate.updateMulti(
                new Query(Criteria.where("rosterPlayerIds").is(id)),
                new Update().pull("rosterPlayerIds", id),
                League.class
        );
        mongoTemplate.remove(
                new Query(Criteria.where("playerId").is(id)),
                "league_player_aliases"
        );
        mongoTemplate.remove(
                new Query(Criteria.where("playerId").is(id)),
                "player_claim_requests"
        );
        playerRepository.deleteById(id);
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForPlayer(id, rosterLeagueIds);
        }
    }
}
