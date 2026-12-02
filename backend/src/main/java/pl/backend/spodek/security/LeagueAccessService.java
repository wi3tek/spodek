package pl.backend.spodek.security;

import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.UserRepository;

import java.util.HashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class LeagueAccessService {

    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final PlayerRepository playerRepository;
    private final MongoTemplate mongoTemplate;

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

    public boolean isPlayerOrAdmin(AppUser user) {
        return user != null && (isAdmin(user) || AppUser.ROLE_PLAYER.equals(user.getEffectiveRole()));
    }

    public boolean isProOrAdmin(AppUser user) {
        return user != null && (isAdmin(user) || AppUser.PLAN_PRO.equals(user.getEffectivePlan()));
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

        return leagueIds;
    }

    public Set<String> getEditorLeagueIds(String userId) {
        Query q = new Query(Criteria.where("editorUserIds").is(userId));
        return new HashSet<>(mongoTemplate.findDistinct(q, "leagueId", Season.class, String.class));
    }

    public boolean canManageLeague(AppUser user, League league) {
        if (user == null || league == null) return false;
        return isAdmin(user) || user.getId().equals(league.getOwnerId());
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
        if (canManageLeague(user, league) || season.getEditorUserIdsSafe().contains(user.getId())) {
            return season;
        }
        throw new AccessDeniedException("Brak uprawnień do edycji meczów w tym sezonie");
    }

    public String resolveDisplayAlias(String leagueId, AppUser user) {
        if (user == null) {
            return "Gość";
        }
        List<Player> userPlayers = playerRepository.findByUserId(user.getId());
        if (userPlayers.isEmpty()) {
            return user.getName();
        }
        if (leagueId != null && !leagueId.isBlank()) {
            List<String> ids = userPlayers.stream().map(Player::getId).toList();
            Query q = new Query(Criteria.where("leagueId").is(leagueId).andOperator(
                    new Criteria().orOperator(
                            Criteria.where("homeSide.players.playerId").in(ids),
                            Criteria.where("awaySide.players.playerId").in(ids)
                    )
            ));
            Match match = mongoTemplate.findOne(q, Match.class);
            if (match != null) {
                for (Player p : userPlayers) {
                    if (isPlayerInMatch(match, p.getId()) && p.getAlias() != null && !p.getAlias().isBlank()) {
                        return p.getAlias();
                    }
                }
            }
        }
        return userPlayers.stream()
                .map(Player::getAlias)
                .filter(a -> a != null && !a.isBlank())
                .findFirst()
                .orElse(user.getName());
    }

    private boolean isPlayerInMatch(Match m, String playerId) {
        boolean inHome = m.getHomeSide() != null && m.getHomeSide().getPlayers() != null
                && m.getHomeSide().getPlayers().stream().anyMatch(ps -> playerId.equals(ps.getPlayerId()));
        if (inHome) return true;
        return m.getAwaySide() != null && m.getAwaySide().getPlayers() != null
                && m.getAwaySide().getPlayers().stream().anyMatch(ps -> playerId.equals(ps.getPlayerId()));
    }

    public void assertCanCommentInSeason(String seasonId) {
        AppUser user = getCurrentUser();
        if (!isPlayerOrAdmin(user)) {
            throw new AccessDeniedException("Tylko zalogowani zweryfikowani gracze mogą komentować mecze");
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