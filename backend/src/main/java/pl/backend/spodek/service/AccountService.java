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
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.dto.LoginResponse;
import pl.backend.spodek.dto.UserProfileDtos;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeaguePlayerAlias;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerClaimRequest;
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
import java.util.stream.Collectors;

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
    private final NotificationService notificationService;
    private final LimitsProperties limitsProperties;
    private final GuestManagementService guestManagementService;

    public UserProfileDtos.AccountLimitsResponse getAccountLimits() {
        AppUser currentUser = accessService.getCurrentUser();
        boolean unlimited = accessService.isAdmin(currentUser);
        String plan = currentUser.getEffectivePlan();
        LimitsProperties.PlanLimits limits = limitsProperties.forPlan(plan);
        long ownedLeaguesCount = leagueRepository.countByOwnerId(currentUser.getId());
        long managedGuestsCount = guestManagementService.countManagedNonInherited(currentUser.getId());
        long inheritedGuestsCount = guestManagementService.countInherited(currentUser.getId());
        return new UserProfileDtos.AccountLimitsResponse(
                plan,
                unlimited,
                limits.maxOwnedLeagues(),
                ownedLeaguesCount,
                limits.maxSeasonsPerLeague(),
                limits.maxLeagueRoster(),
                unlimited ? 0 : limits.maxGuests(),
                managedGuestsCount,
                inheritedGuestsCount,
                limits.maxEditorsPerSeason(),
                limits.maxMatchesPerDay()
        );
    }

    public LoginResponse updateMyProfile(UserProfileDtos.UpdateProfileRequest request, HttpServletResponse response) {
        AppUser currentUser = accessService.getCurrentUser();
        String normalizedAvatar = InputSanitizer.normalizeHttpUrl(request.avatarUrl(), "URL avatara", 1024);
        Player ownPlayer = playerRepository.findFirstByUserId(currentUser.getId()).orElse(null);

        authService.evictUserCache(currentUser);
        if (request.allowLeagueAutoAdd() != null) {
            currentUser.setAllowLeagueAutoAdd(request.allowLeagueAutoAdd());
        }
        if (ownPlayer != null) {
            // Nazwa profilu = alias gracza: jedna ścieżka, jedna walidacja (max 24, unikalność globalna)
            currentUser.setAvatarUrl(normalizedAvatar);
            ownPlayer.setImageUrl(normalizedAvatar);
            aliasPolicyService.changeGlobalAlias(currentUser, ownPlayer, request.name());
        } else {
            String newName = InputSanitizer.trimBounded(request.name(), "Nazwa profilu", AliasPolicyService.MAX_ALIAS_LENGTH, true);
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
        clearDomainCaches();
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

        List<Player> managedGuests = playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUser.getId());
        long linkedWithMatches = 0;
        long emptyLinked = 0;
        for (Player p : linkedPlayers) {
            if (matchRepository.countByPlayerInvolvement(p.getId()) > 0) {
                linkedWithMatches++;
            } else {
                emptyLinked++;
            }
        }
        long guestsWithMatches = 0;
        long emptyGuests = 0;
        for (Player g : managedGuests) {
            if (matchRepository.countByPlayerInvolvement(g.getId()) > 0) {
                guestsWithMatches++;
            } else {
                emptyGuests++;
            }
        }

        return new UserProfileDtos.DeleteAccountPreviewResponse(
                emptyCount,
                leaguesWithMatches,
                linkedPlayers.size(),
                managedGuests.size(),
                linkedWithMatches,
                emptyLinked,
                guestsWithMatches,
                emptyGuests
        );
    }

    public void deleteMyAccount(UserProfileDtos.DeleteAccountRequest request, HttpServletResponse response) {
        AppUser currentUser = accessService.getCurrentUser();
        List<AppUser> allUsers = userRepository.findAll();
        if (AppUser.ROLE_ADMIN.equals(currentUser.getEffectiveRole())) {
            long adminCount = allUsers.stream()
                    .filter(u -> AppUser.ROLE_ADMIN.equals(u.getEffectiveRole()))
                    .count();
            if (adminCount <= 1) {
                throw new IllegalStateException("Nie można usunąć jedynego konta administratora.");
            }
        }

        String currentUserId = currentUser.getId();
        List<Player> managedGuests = playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUserId);
        List<Player> linkedPlayers = playerRepository.findByUserId(currentUserId);

        List<League> ownedLeagues = leagueRepository.findByOwnerId(currentUserId);
        UserProfileDtos.LeagueAction action = request != null && request.leagueAction() != null
                ? request.leagueAction()
                : UserProfileDtos.LeagueAction.ARCHIVE_PUBLIC;
        Map<String, String> transferTargets = request != null && request.transferTargets() != null
                ? request.transferTargets()
                : Map.of();

        List<String> otherAdminIds = allUsers.stream()
                .filter(u -> AppUser.ROLE_ADMIN.equals(u.getEffectiveRole()) && !u.getId().equals(currentUserId))
                .map(AppUser::getId)
                .toList();
        String fallbackAdminId = otherAdminIds.isEmpty() ? null : otherAdminIds.get(0);
        Set<String> activeOtherUserIds = allUsers.stream()
                .map(AppUser::getId)
                .filter(id -> id != null && !id.equals(currentUserId))
                .collect(Collectors.toSet());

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
                    if (targetUserId == null || targetUserId.isBlank() || targetUserId.equals(currentUserId)) {
                        throw new IllegalArgumentException("Wybierz nowego właściciela dla ligi: " + league.getName());
                    }
                    AppUser newOwner = userRepository.findById(targetUserId)
                            .orElseThrow(() -> new NoSuchElementException("Wybrany nowy właściciel nie istnieje"));
                    league.setOwnerId(newOwner.getId());
                    leagueRepository.save(league);

                    if (!newOwner.isOnboardingDone() || newOwner.hasLegacyPlayerRole()) {
                        if (newOwner.hasLegacyPlayerRole()) {
                            newOwner.setRole(AppUser.ROLE_USER);
                        }
                        newOwner.setOnboardingCompleted(true);
                        userRepository.save(newOwner);
                        authService.evictUserCache(newOwner);
                    }
                }
            }
        }

        // Profile/goście z 0 meczów są usuwani trwale; mający >= 1 mecz podlegają odpięciu / dziedziczeniu.
        LocalDateTime now = LocalDateTime.now();
        List<String> orphanAliases = new ArrayList<>();
        List<String> playersToDelete = new ArrayList<>();

        for (Player guest : managedGuests) {
            if (matchRepository.countByPlayerInvolvement(guest.getId()) == 0) {
                playersToDelete.add(guest.getId());
                continue;
            }
            String newManagerId = playerLinkService.resolveSingleActiveLeagueOwner(
                    guest.getId(), currentUserId, activeOtherUserIds::contains);
            if (newManagerId == null) {
                orphanAliases.add(guest.getAlias() != null ? guest.getAlias() : guest.getId());
                log.warn("Gość {} ({}) staje się osierocony po usunięciu konta {}", guest.getAlias(), guest.getId(), currentUserId);
            }
            guest.setPreviousManagedByUserId(currentUserId);
            guest.setManagedByUserId(newManagerId);
            guest.setInheritedGuest(true);
            guest.setUnlinkedAt(now);
            playerRepository.save(guest);
        }

        // Własny profil z >= 1 meczem zostaje jako gość odziedziczony (bez usuwania meczów ani ELO!)
        for (Player player : linkedPlayers) {
            if (matchRepository.countByPlayerInvolvement(player.getId()) == 0) {
                playersToDelete.add(player.getId());
                continue;
            }
            String newManagerId = playerLinkService.resolveSingleActiveLeagueOwner(
                    player.getId(), currentUserId, activeOtherUserIds::contains);
            if (newManagerId == null) {
                orphanAliases.add(player.getAlias() != null ? player.getAlias() : player.getId());
            }
            playerLinkService.unlinkToInheritedGuest(player, newManagerId);
        }

        purgeDeletedPlayers(playersToDelete, currentUserId);

        if (!orphanAliases.isEmpty() && !otherAdminIds.isEmpty()) {
            String summary = String.join(", ", orphanAliases);
            String title = "Osieroceni goście do przypisania";
            String message = "Po usunięciu konta (" + currentUser.getName() + ") bez opiekuna pozostali gracze: "
                    + summary + ". Przypisz opiekuna w panelu administratora.";
            for (String adminId : otherAdminIds) {
                notificationService.createAndPush(
                        adminId,
                        AppNotification.TYPE_PLAYER_TRANSFER,
                        title,
                        message,
                        null,
                        null,
                        "/admin"
                );
            }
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

        log.info("🗑️ Usunięto konto użytkownika {} (usunięto trwale {} pustych profili, odpięto/przekazano {} profili z meczami).",
                currentUser.getEmail(), playersToDelete.size(),
                (linkedPlayers.size() + managedGuests.size() - playersToDelete.size()));
    }

    private void purgeDeletedPlayers(List<String> playerIds, String currentUserId) {
        if (!playerIds.isEmpty()) {
            Object[] idArray = playerIds.toArray();
            mongoTemplate.updateMulti(
                    new Query(Criteria.where("rosterPlayerIds").in(playerIds)),
                    new Update().pullAll("rosterPlayerIds", idArray),
                    League.class
            );
            mongoTemplate.updateMulti(
                    new Query(Criteria.where("presentPlayerIds").in(playerIds)),
                    new Update().pullAll("presentPlayerIds", idArray),
                    Matchweek.class
            );
            mongoTemplate.remove(
                    new Query(Criteria.where("playerId").in(playerIds)),
                    LeaguePlayerAlias.class
            );
            playerRepository.deleteAllById(playerIds);
        }

        List<Criteria> claimTargets = new ArrayList<>();
        claimTargets.add(Criteria.where("claimantUserId").is(currentUserId));
        claimTargets.add(Criteria.where("managerUserId").is(currentUserId));
        if (!playerIds.isEmpty()) {
            claimTargets.add(Criteria.where("playerId").in(playerIds));
            claimTargets.add(Criteria.where("playerBId").in(playerIds));
        }
        mongoTemplate.remove(
                new Query(new Criteria().andOperator(
                        Criteria.where("status").in(
                                PlayerClaimRequest.STATUS_PENDING,
                                PlayerClaimRequest.STATUS_BLOCKED,
                                PlayerClaimRequest.STATUS_MERGING
                        ),
                        new Criteria().orOperator(claimTargets)
                )),
                PlayerClaimRequest.class
        );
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
        for (String name : List.of(
                "playersCache",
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
                "playerCareerStats",
                "knownMediaUrls",
                "mediaProxyBytes"
        )) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) cache.clear();
        }
    }
}
