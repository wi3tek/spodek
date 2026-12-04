package pl.backend.spodek.service;

import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.LoginResponse;
import pl.backend.spodek.dto.UserProfileDtos;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.LeagueTeamAliasRepository;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.RefreshTokenRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.SupportThreadRepository;
import pl.backend.spodek.repository.UserRepository;
import org.springframework.data.mongodb.core.query.Update;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;

import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class AccountService {

    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;
    private final LeagueTeamAliasRepository leagueTeamAliasRepository;
    private final SeasonRepository seasonRepository;
    private final MatchRepository matchRepository;
    private final MatchweekRepository matchweekRepository;
    private final PlayerRepository playerRepository;
    private final PlayerRatingHistoryRepository ratingHistoryRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final SupportThreadRepository supportThreadRepository;
    private final LeagueAccessService accessService;
    private final AuthService authService;
    private final CacheManager cacheManager;
    private final MongoTemplate mongoTemplate;
    private final PlayerLinkService playerLinkService;
    private final AliasPolicyService aliasPolicyService;
    private final LeaguePlayerAliasRepository leaguePlayerAliasRepository;

    public LoginResponse updateMyProfile(UserProfileDtos.UpdateProfileRequest request, HttpServletResponse response) {
        AppUser currentUser = accessService.getCurrentUser();
        String normalizedAvatar = InputSanitizer.normalizeHttpUrl(request.avatarUrl(), "URL avatara", 1024);
        Player ownPlayer = playerRepository.findFirstByUserId(currentUser.getId()).orElse(null);

        authService.evictUserCache(currentUser);
        if (ownPlayer != null) {
            // Nazwa profilu = alias gracza: jedna ścieżka, jedna walidacja (max 40, unikalność globalna)
            currentUser.setAvatarUrl(normalizedAvatar);
            aliasPolicyService.changeGlobalAlias(currentUser, ownPlayer, request.name());
        } else {
            String newName = InputSanitizer.trimBounded(request.name(), "Nazwa profilu", 60, true);
            userRepository.findByEmailOrName(newName, newName)
                    .filter(existing -> !existing.getId().equals(currentUser.getId()))
                    .ifPresent(existing -> {
                        throw new AliasTakenException("Nazwa '" + newName + "' jest już zajęta.");
                    });
            currentUser.setName(newName);
            currentUser.setAvatarUrl(normalizedAvatar);
        }

        AppUser saved = userRepository.save(currentUser);
        authService.evictUserCache(saved);
        return authService.issueSession(saved, response);
    }

    public UserProfileDtos.DeleteAccountPreviewResponse getDeletePreview() {
        AppUser currentUser = accessService.getCurrentUser();
        List<League> ownedLeagues = leagueRepository.findByOwnerId(currentUser.getId());
        List<Player> linkedPlayers = playerRepository.findByUserId(currentUser.getId());

        long emptyCount = 0;
        List<UserProfileDtos.LeagueDeleteItem> leaguesWithMatches = new ArrayList<>();

        for (League league : ownedLeagues) {
            List<Season> seasons = seasonRepository.findByLeagueId(league.getId());
            if (hasMatchesInLeague(seasons)) {
                List<UserProfileDtos.TransferCandidate> candidates = findTransferCandidates(league.getId(), seasons, currentUser.getId());
                leaguesWithMatches.add(new UserProfileDtos.LeagueDeleteItem(
                        league.getId(),
                        league.getName(),
                        seasons.size(),
                        candidates
                ));
            } else {
                emptyCount++;
            }
        }

        return new UserProfileDtos.DeleteAccountPreviewResponse(
                emptyCount,
                leaguesWithMatches,
                linkedPlayers.size(),
                playerRepository.countByManagedByUserIdAndUserIdIsNull(currentUser.getId())
        );
    }

    public void deleteMyAccount(UserProfileDtos.DeleteAccountRequest request, HttpServletResponse response) {
        AppUser currentUser = accessService.getCurrentUser();
        if (AppUser.ROLE_ADMIN.equals(currentUser.getEffectiveRole())) {
            long adminCount = userRepository.findAll().stream()
                    .filter(u -> AppUser.ROLE_ADMIN.equals(u.getEffectiveRole()))
                    .count();
            if (adminCount <= 1) {
                throw new IllegalStateException("Nie można usunąć jedynego konta administratora.");
            }
        }

        // Opiekunów wyznaczamy przed obsługą lig (mecze i ligi jeszcze istnieją)
        String currentUserId = currentUser.getId();
        List<Player> managedGuests = playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUserId);
        List<Player> linkedPlayers = playerRepository.findByUserId(currentUserId);
        Map<String, String> newManagers = new HashMap<>();
        for (Player p : managedGuests) {
            newManagers.put(p.getId(), playerLinkService.resolveFallbackManager(p.getId(), currentUserId));
        }
        for (Player p : linkedPlayers) {
            newManagers.put(p.getId(), playerLinkService.resolveFallbackManager(p.getId(), currentUserId));
        }

        List<League> ownedLeagues = leagueRepository.findByOwnerId(currentUserId);
        UserProfileDtos.LeagueAction action = request != null && request.leagueAction() != null
                ? request.leagueAction()
                : UserProfileDtos.LeagueAction.ARCHIVE_PUBLIC;
        Map<String, String> transferTargets = request != null && request.transferTargets() != null
                ? request.transferTargets()
                : Map.of();

        String fallbackAdminId = userRepository.findAll().stream()
                .filter(u -> AppUser.ROLE_ADMIN.equals(u.getEffectiveRole()) && !u.getId().equals(currentUser.getId()))
                .map(AppUser::getId)
                .findFirst()
                .orElse(null);

        for (League league : ownedLeagues) {
            List<Season> seasons = seasonRepository.findByLeagueId(league.getId());
            if (!hasMatchesInLeague(seasons)) {
                deleteLeagueData(league, seasons);
                continue;
            }

            switch (action) {
                case DELETE_ALL -> deleteLeagueData(league, seasons);
                case ARCHIVE_PUBLIC -> archiveLeaguePublic(league, seasons, fallbackAdminId);
                case TRANSFER_OWNER -> {
                    String targetUserId = transferTargets.get(league.getId());
                    if (targetUserId == null || targetUserId.isBlank() || targetUserId.equals(currentUser.getId())) {
                        throw new IllegalArgumentException("Wybierz nowego właściciela dla ligi: " + league.getName());
                    }
                    AppUser newOwner = userRepository.findById(targetUserId)
                            .orElseThrow(() -> new NoSuchElementException("Wybrany nowy właściciel nie istnieje"));
                    league.setOwnerId(newOwner.getId());
                    leagueRepository.save(league);

                    if (AppUser.ROLE_USER.equals(newOwner.getEffectiveRole())) {
                        newOwner.setRole(AppUser.ROLE_PLAYER);
                        newOwner.setOnboardingCompleted(true);
                        userRepository.save(newOwner);
                        authService.evictUserCache(newOwner);
                    }
                }
            }
        }

        // Goście przechodzą na właściciela ligi (fallback: brak opiekuna - widoczni dla admina jako osieroceni)
        for (Player guest : managedGuests) {
            String newManagerId = newManagers.get(guest.getId());
            if (newManagerId == null) {
                log.warn("Gość {} ({}) traci opiekuna bez następcy (konto {})", guest.getAlias(), guest.getId(), currentUserId);
            }
            guest.setPreviousManagedByUserId(currentUserId);
            guest.setManagedByUserId(newManagerId);
            playerRepository.save(guest);
        }

        // Własny profil zostaje jako gość (bez usuwania meczów ani ELO!)
        for (Player player : linkedPlayers) {
            playerLinkService.unlinkToGuest(player, newManagers.get(player.getId()));
        }

        refreshTokenRepository.deleteByUserId(currentUser.getId());
        supportThreadRepository.deleteByUserId(currentUser.getId());
        mongoTemplate.remove(
                new Query(new Criteria().orOperator(
                        Criteria.where("requesterId").is(currentUser.getId()),
                        Criteria.where("recipientId").is(currentUser.getId())
                )),
                Friendship.class
        );
        mongoTemplate.remove(new Query(Criteria.where("userId").is(currentUser.getId())), AppNotification.class);
        authService.evictUserCache(currentUser);
        userRepository.delete(currentUser);
        clearDomainCaches();
        authService.clearRefreshCookie(response);

        log.info("🗑️ Usunięto konto użytkownika {} (odpięto {} profili Player, przekazano {} gości).",
                currentUser.getEmail(), linkedPlayers.size(), managedGuests.size());
    }

    private boolean hasMatchesInLeague(List<Season> seasons) {
        if (seasons.isEmpty()) return false;
        List<String> seasonIds = seasons.stream().map(Season::getId).toList();
        return mongoTemplate.exists(new Query(Criteria.where("seasonId").in(seasonIds)), Match.class);
    }

    private List<UserProfileDtos.TransferCandidate> findTransferCandidates(
            String leagueId,
            List<Season> seasons,
            String excludeUserId
    ) {
        Map<String, String> aliasByUserId = new LinkedHashMap<>();

        List<Match> leagueMatches = mongoTemplate.find(new Query(Criteria.where("leagueId").is(leagueId)), Match.class);
        Set<String> leaguePlayerIds = new HashSet<>();
        for (Match m : leagueMatches) {
            if (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null) {
                m.getHomeSide().getPlayers().forEach(ps -> leaguePlayerIds.add(ps.getPlayerId()));
            }
            if (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null) {
                m.getAwaySide().getPlayers().forEach(ps -> leaguePlayerIds.add(ps.getPlayerId()));
            }
        }

        if (!leaguePlayerIds.isEmpty()) {
            for (Player p : playerRepository.findAllById(leaguePlayerIds)) {
                if (p.getUserId() != null && !p.getUserId().isBlank() && !p.getUserId().equals(excludeUserId)) {
                    aliasByUserId.putIfAbsent(p.getUserId(), p.getAlias());
                }
            }
        }

        for (Season s : seasons) {
            for (String editorId : s.getEditorUserIdsSafe()) {
                if (!editorId.equals(excludeUserId)) {
                    aliasByUserId.putIfAbsent(editorId, "Edytor sezonu");
                }
            }
        }

        if (aliasByUserId.isEmpty()) {
            return List.of();
        }

        return userRepository.findAllById(aliasByUserId.keySet()).stream()
                .map(u -> new UserProfileDtos.TransferCandidate(u.getId(), u.getName(), aliasByUserId.get(u.getId())))
                .sorted(Comparator.comparing(UserProfileDtos.TransferCandidate::userName, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    private void archiveLeaguePublic(League league, List<Season> seasons, String fallbackAdminId) {
        league.setOwnerId(fallbackAdminId);
        league.setVisibility(League.VISIBILITY_PUBLIC);
        league.setStatus("ARCHIVED");
        leagueRepository.save(league);

        for (Season s : seasons) {
            if (!"FINISHED".equalsIgnoreCase(s.getStatus())) {
                s.setStatus("FINISHED");
                if (s.getEndDate() == null) {
                    s.setEndDate(LocalDateTime.now());
                }
                seasonRepository.save(s);
            }
        }
    }

    private void deleteLeagueData(League league, List<Season> seasons) {
        String leagueId = league.getId();
        if (!seasons.isEmpty()) {
            List<String> seasonIds = seasons.stream().map(Season::getId).toList();
            matchweekRepository.deleteBySeasonIdIn(seasonIds);
        }
        matchRepository.deleteByLeagueId(leagueId);
        ratingHistoryRepository.deleteByLeagueId(leagueId);
        seasonRepository.deleteByLeagueId(leagueId);
        leagueTeamAliasRepository.deleteByLeagueId(leagueId);
        leaguePlayerAliasRepository.deleteByLeagueId(leagueId);

        mongoTemplate.updateMulti(
                new Query(Criteria.where("watchedLeagueIds").is(leagueId)),
                new Update().pull("watchedLeagueIds", leagueId),
                AppUser.class
        );

        leagueRepository.delete(league);
    }

    private void clearDomainCaches() {
        for (String name : List.of("playersCache", "seasonById", "seasonByCode", "leagueIdBySeason", "liveResponse", "stats", "teamStats", "leagueTeamAliases", "playerProfileStats")) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) cache.clear();
        }
    }
}
