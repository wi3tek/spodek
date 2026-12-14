package pl.backend.spodek.security;

import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeaguePlayerAlias;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.UserRepository;

import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class LeagueAccessService {

    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final PlayerRepository playerRepository;
    private final LeaguePlayerAliasRepository leaguePlayerAliasRepository;
    private final MongoTemplate mongoTemplate;
    private final LimitsProperties limitsProperties;

    public AppUser getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Brak uwierzytelnionego użytkownika");
        }

        Object principal = authentication.getPrincipal();
        if (principal instanceof AppUserContext ctx && ctx.getId() != null) {
            return userRepository.findById(ctx.getId())
                    .orElseThrow(() -> new AccessDeniedException("Użytkownik nie istnieje"));
        }

        String name = authentication.getName();
        return userRepository.findByEmailOrName(name, name)
                .orElseThrow(() -> new AccessDeniedException("Użytkownik nie istnieje"));
    }

    public boolean isAdmin(AppUser user) {
        return user != null && AppUser.ROLE_ADMIN.equals(user.getEffectiveRole());
    }

    public boolean canPlayOrOrganize(AppUser user) {
        return user != null && user.isOnboardingDone() && !isAdmin(user);
    }

    public boolean isProOrAdmin(AppUser user) {
        return user != null && (isAdmin(user) || AppUser.PLAN_PRO.equals(user.getEffectivePlan()));
    }

    public String resolveOwnerPlan(League league, AppUser fallbackUser) {
        if (league != null && league.getOwnerId() != null && !league.getOwnerId().isBlank()) {
            if (fallbackUser != null && league.getOwnerId().equals(fallbackUser.getId())) {
                return fallbackUser.getEffectivePlan();
            }
            return userRepository.findById(league.getOwnerId())
                    .map(AppUser::getEffectivePlan)
                    .orElse(AppUser.PLAN_FREE);
        }
        return fallbackUser != null ? fallbackUser.getEffectivePlan() : AppUser.PLAN_FREE;
    }

    public LimitsProperties.PlanLimits resolveLeagueLimits(League league, AppUser fallbackUser) {
        return limitsProperties.forPlan(resolveOwnerPlan(league, fallbackUser));
    }

    public void assertNewRosterAddition(League league, AppUser fallbackUser) {
        if (league == null) return;
        String ownerPlan = resolveOwnerPlan(league, fallbackUser);
        int maxRoster = limitsProperties.forPlan(ownerPlan).maxLeagueRoster();
        if (league.getRosterPlayerIdsSafe().size() >= maxRoster) {
            throw new IllegalStateException("Osiągnięto limit " + maxRoster + " graczy w kadrze ligi dla planu "
                    + ownerPlan + (AppUser.PLAN_FREE.equals(ownerPlan) ? ". Przejdź na plan PRO, aby powiększyć kadrę." : "."));
        }
    }

    public void assertLeagueRosterLimit(League league, Collection<String> candidatePlayerIds, AppUser fallbackUser) {
        if (league == null || candidatePlayerIds == null || candidatePlayerIds.isEmpty()) {
            return;
        }
        Set<String> currentRoster = league.getRosterPlayerIdsSafe();
        long newAdditions = candidatePlayerIds.stream()
                .filter(id -> id != null && !id.isBlank())
                .distinct()
                .filter(id -> !currentRoster.contains(id))
                .count();
        if (newAdditions == 0) {
            return;
        }
        String ownerPlan = resolveOwnerPlan(league, fallbackUser);
        int maxRoster = limitsProperties.forPlan(ownerPlan).maxLeagueRoster();
        if (currentRoster.size() + newAdditions > maxRoster) {
            throw new IllegalStateException("Osiągnięto limit " + maxRoster + " graczy w kadrze ligi dla planu "
                    + ownerPlan + (AppUser.PLAN_FREE.equals(ownerPlan) ? ". Przejdź na plan PRO, aby powiększyć kadrę." : "."));
        }
    }

    public Set<String> resolveAllowedGuestManagerIds(AppUser currentUser, League league) {
        Set<String> managerIds = new LinkedHashSet<>();
        if (currentUser != null && currentUser.getId() != null && !currentUser.getId().isBlank()) {
            managerIds.add(currentUser.getId());
        }
        if (league == null) {
            return managerIds;
        }
        if (league.getOwnerId() != null && !league.getOwnerId().isBlank()) {
            managerIds.add(league.getOwnerId());
        }
        seasonRepository.findByLeagueId(league.getId()).forEach(season ->
                managerIds.addAll(season.getEditorUserIdsSafe())
        );
        Set<String> rosterIds = league.getRosterPlayerIdsSafe();
        if (!rosterIds.isEmpty()) {
            playerRepository.findAllById(rosterIds).forEach(p -> {
                if (p.getUserId() != null && !p.getUserId().isBlank()) {
                    managerIds.add(p.getUserId());
                }
            });
        }
        return managerIds;
    }

    public void validateLeaguePlayerIds(String leagueId, Collection<String> playerIds) {
        if (playerIds == null || playerIds.isEmpty()) {
            return;
        }
        Set<String> requestedIds = playerIds.stream()
                .filter(id -> id != null && !id.isBlank())
                .map(String::trim)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (requestedIds.isEmpty()) {
            return;
        }

        Map<String, Player> playersById = playerRepository.findAllById(requestedIds).stream()
                .collect(Collectors.toMap(Player::getId, p -> p, (a, b) -> a));
        for (String requestedId : requestedIds) {
            if (!playersById.containsKey(requestedId)) {
                throw new IllegalArgumentException("Gracz nie istnieje: " + requestedId);
            }
        }

        Set<String> userIds = playersById.values().stream()
                .map(Player::getUserId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        Map<String, AppUser> usersById = userIds.isEmpty()
                ? Map.of()
                : userRepository.findAllById(userIds).stream()
                        .collect(Collectors.toMap(AppUser::getId, u -> u, (a, b) -> a));

        for (Player player : playersById.values()) {
            String uid = player.getUserId();
            if (uid != null && !uid.isBlank()) {
                AppUser user = usersById.get(uid);
                if (user != null && isAdmin(user)) {
                    throw new IllegalArgumentException("Konto administratora nie może brać udziału w meczu.");
                }
            }
        }

        if (leagueId == null || leagueId.isBlank()) {
            throw new IllegalArgumentException("Brak identyfikatora ligi.");
        }
        League league = getLeagueOrThrow(leagueId);
        Set<String> rosterIds = league.getRosterPlayerIdsSafe();

        List<Player> remainingToCheck = new java.util.ArrayList<>();
        for (Player player : playersById.values()) {
            if (rosterIds.contains(player.getId())) {
                continue;
            }
            String uid = player.getUserId();
            if (uid != null && !uid.isBlank() && usersById.containsKey(uid)) {
                continue;
            }
            remainingToCheck.add(player);
        }

        if (remainingToCheck.isEmpty()) {
            return;
        }

        Set<String> matchPlayerIds = new HashSet<>();
        List<String> remainingIds = remainingToCheck.stream().map(Player::getId).toList();
        Query homeQuery = new Query(Criteria.where("leagueId").is(leagueId)
                .and("homeSide.players.playerId").in(remainingIds));
        matchPlayerIds.addAll(mongoTemplate.findDistinct(homeQuery, "homeSide.players.playerId", Match.class, String.class));
        Query awayQuery = new Query(Criteria.where("leagueId").is(leagueId)
                .and("awaySide.players.playerId").in(remainingIds));
        matchPlayerIds.addAll(mongoTemplate.findDistinct(awayQuery, "awaySide.players.playerId", Match.class, String.class));

        AppUser currentUser = null;
        try {
            currentUser = getCurrentUser();
        } catch (AccessDeniedException ignored) {
            // Brak kontekstu sesji (np. wywołanie systemowe)
        }
        Set<String> allowedManagerIds = resolveAllowedGuestManagerIds(currentUser, league);

        for (Player player : remainingToCheck) {
            if (matchPlayerIds.contains(player.getId())) {
                continue;
            }
            boolean isGuest = player.getUserId() == null || player.getUserId().isBlank();
            if (isGuest && player.getManagedByUserId() != null && allowedManagerIds.contains(player.getManagedByUserId())) {
                continue;
            }
            throw new AccessDeniedException("Gracz " + player.getId() + " nie należy do tej ligi ani do dozwolonego opiekuna.");
        }
    }

    public Set<String> getMemberLeagueIds(String userId) {
        List<Player> linkedPlayers = playerRepository.findByUserId(userId);
        if (linkedPlayers.isEmpty()) {
            return Set.of();
        }

        Set<String> leagueIds = new HashSet<>();
        List<String> legacyPlayerIds = linkedPlayers.stream()
                .peek(p -> {
                    if (p.getLeagueId() != null && !p.getLeagueId().isBlank()) {
                        leagueIds.add(p.getLeagueId());
                    }
                })
                .filter(p -> p.getLeagueId() == null || p.getLeagueId().isBlank())
                .map(Player::getId)
                .toList();

        if (!legacyPlayerIds.isEmpty()) {
            Query matchQuery = new Query(new Criteria().orOperator(
                    Criteria.where("homeSide.players.playerId").in(legacyPlayerIds),
                    Criteria.where("awaySide.players.playerId").in(legacyPlayerIds)
            ));
            List<String> playedLeagueIds = mongoTemplate.findDistinct(matchQuery, "leagueId", Match.class, String.class);
            leagueIds.addAll(playedLeagueIds);
        }

        List<String> allPlayerIds = linkedPlayers.stream().map(Player::getId).toList();
        Query rosterQuery = new Query(Criteria.where("rosterPlayerIds").in(allPlayerIds));
        mongoTemplate.find(rosterQuery, League.class).forEach(l -> leagueIds.add(l.getId()));

        return leagueIds;
    }

    public Set<String> getPlayedLeagueIds(String userId) {
        List<Player> linkedPlayers = playerRepository.findByUserId(userId);
        if (linkedPlayers.isEmpty()) {
            return Set.of();
        }
        List<String> allPlayerIds = linkedPlayers.stream().map(Player::getId).toList();
        Query matchQuery = new Query(new Criteria().orOperator(
                Criteria.where("homeSide.players.playerId").in(allPlayerIds),
                Criteria.where("awaySide.players.playerId").in(allPlayerIds)
        ));
        return new HashSet<>(mongoTemplate.findDistinct(matchQuery, "leagueId", Match.class, String.class));
    }

    public Set<String> getEditorLeagueIds(String userId) {
        Query q = new Query(Criteria.where("editorUserIds").is(userId));
        return new HashSet<>(mongoTemplate.findDistinct(q, "leagueId", Season.class, String.class));
    }

    public boolean canManageLeague(AppUser user, League league) {
        if (user == null || league == null || user.getId() == null) return false;
        return !isAdmin(user) && user.getId().equals(league.getOwnerId());
    }

    public boolean canViewLeague(AppUser user, League league, Set<String> memberLeagueIds, Set<String> editorLeagueIds) {
        if (user == null || league == null) return false;
        if (canManageLeague(user, league)) return true;
        if (League.VISIBILITY_PUBLIC.equals(league.getEffectiveVisibility())) return true;
        if (user.getWatchedLeagueIdsSafe().contains(league.getId())) return true;
        if (memberLeagueIds.contains(league.getId())) return true;
        return editorLeagueIds.contains(league.getId());
    }

    public League getLeagueOrThrow(String leagueId) {
        return leagueRepository.findById(leagueId)
                .orElseThrow(() -> new NoSuchElementException("Liga nie istnieje: " + leagueId));
    }

    public Season getSeasonOrThrow(String seasonId) {
        return seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Sezon nie istnieje: " + seasonId));
    }

    public League assertCanViewLeague(String leagueId) {
        return assertCanViewLeague(getCurrentUser(), leagueId);
    }

    public League assertCanViewLeague(AppUser user, String leagueId) {
        if (user == null) {
            throw new AccessDeniedException("Brak dostępu do tej ligi");
        }
        League league = getLeagueOrThrow(leagueId);
        if (canManageLeague(user, league)
                || League.VISIBILITY_PUBLIC.equals(league.getEffectiveVisibility())
                || user.getWatchedLeagueIdsSafe().contains(league.getId())) {
            return league;
        }
        if (!canViewLeague(user, league, getMemberLeagueIds(user.getId()), getEditorLeagueIds(user.getId()))) {
            throw new AccessDeniedException("Brak dostępu do tej ligi");
        }
        return league;
    }

    public League assertCanManageLeague(String leagueId) {
        AppUser user = getCurrentUser();
        League league = getLeagueOrThrow(leagueId);
        if (!canManageLeague(user, league)) {
            throw new AccessDeniedException("Tylko właściciel ligi może wykonać tę operację");
        }
        return league;
    }

    public Season assertCanViewSeason(String seasonId) {
        Season season = getSeasonOrThrow(seasonId);
        assertCanViewLeague(season.getLeagueId());
        return season;
    }

    public Season assertCanEditSeasonMatches(String seasonId) {
        AppUser user = getCurrentUser();
        Season season = getSeasonOrThrow(seasonId);
        League league = getLeagueOrThrow(season.getLeagueId());
        if (!isAdmin(user) && (canManageLeague(user, league) || season.getEditorUserIdsSafe().contains(user.getId()))) {
            return season;
        }
        throw new AccessDeniedException("Brak uprawnień do edycji meczów w tym sezonie");
    }

    public void assertCanDeleteMatch(Match match) {
        if (match == null) {
            throw new NoSuchElementException("Mecz nie istnieje");
        }
        AppUser user = getCurrentUser();
        Season season = getSeasonOrThrow(match.getSeasonId());
        if (Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Nie można usuwać meczów w zakończonym sezonie.");
        }
        League league = getLeagueOrThrow(season.getLeagueId());
        if (canManageLeague(user, league)) {
            return;
        }
        if (!isAdmin(user) && season.getEditorUserIdsSafe().contains(user.getId())) {
            if (user.getId() != null && user.getId().equals(match.getCreatedBy())) {
                return;
            }
            throw new AccessDeniedException("Edytor sezonu może usuwać wyłącznie mecze dodane przez siebie.");
        }
        throw new AccessDeniedException("Brak uprawnień do usunięcia tego meczu");
    }

    /** 1 konto = 1 profil: alias ligowy (jeśli ustawiony) albo globalny alias profilu, w ostateczności nazwa konta. */
    public String resolveDisplayAlias(String leagueId, AppUser user) {
        if (user == null) {
            return "Gość";
        }
        Player player = playerRepository.findFirstByUserId(user.getId()).orElse(null);
        if (player == null) {
            return user.getName();
        }
        if (leagueId != null && !leagueId.isBlank()) {
            String leagueAlias = leaguePlayerAliasRepository.findByLeagueIdAndPlayerId(leagueId, player.getId())
                    .map(LeaguePlayerAlias::getLeagueAlias)
                    .filter(a -> !a.isBlank())
                    .orElse(null);
            if (leagueAlias != null) {
                return leagueAlias;
            }
        }
        return player.getAlias() != null && !player.getAlias().isBlank() ? player.getAlias() : user.getName();
    }

    public void assertCanCommentInSeason(String seasonId) {
        AppUser user = getCurrentUser();
        if (!canPlayOrOrganize(user)) {
            throw new AccessDeniedException("Konto administratora lub nieaktywne konto nie może komentować meczów");
        }
        Season season = getSeasonOrThrow(seasonId);
        if (Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Sezon został zakończony — dodawanie nowych komentarzy jest zablokowane");
        }
        League league = getLeagueOrThrow(season.getLeagueId());
        if (canManageLeague(user, league)
                || season.getEditorUserIdsSafe().contains(user.getId())
                || canViewLeague(user, league, getMemberLeagueIds(user.getId()), getEditorLeagueIds(user.getId()))) {
            return;
        }
        throw new AccessDeniedException("Brak dostępu do komentowania meczów w tej lidze");
    }
}