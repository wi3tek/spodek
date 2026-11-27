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
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.RefreshTokenRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.SupportThreadRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.net.URI;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AccountService {

    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;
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

    public LoginResponse updateMyProfile(UserProfileDtos.UpdateProfileRequest request, HttpServletResponse response) {
        AppUser currentUser = accessService.getCurrentUser();
        String newName = request.name().trim();

        userRepository.findByEmailOrName(newName, newName)
                .filter(existing -> !existing.getId().equals(currentUser.getId()))
                .ifPresent(existing -> {
                    throw new IllegalStateException("Nazwa '" + newName + "' jest już zajęta.");
                });

        String normalizedAvatar = normalizeAvatarUrl(request.avatarUrl());

        authService.evictUserCache(currentUser);
        currentUser.setName(newName);
        currentUser.setAvatarUrl(normalizedAvatar);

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
                linkedPlayers.size()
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

        List<League> ownedLeagues = leagueRepository.findByOwnerId(currentUser.getId());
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

        // Odpinamy wszystkie profile Player od usuwanego Usera (bez usuwania meczów ani ELO!)
        List<Player> linkedPlayers = playerRepository.findByUserId(currentUser.getId());
        for (Player player : linkedPlayers) {
            player.setUserId(null);
            playerRepository.save(player);
        }

        refreshTokenRepository.deleteByUserId(currentUser.getId());
        supportThreadRepository.deleteByUserId(currentUser.getId());
        authService.evictUserCache(currentUser);
        userRepository.delete(currentUser);
        clearDomainCaches();
        authService.clearRefreshCookie(response);

        log.info("🗑️ Usunięto konto użytkownika {} (odpięto {} profili Player).", currentUser.getEmail(), linkedPlayers.size());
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

        for (Player p : playerRepository.findByLeagueId(leagueId)) {
            if (p.getUserId() != null && !p.getUserId().isBlank() && !p.getUserId().equals(excludeUserId)) {
                aliasByUserId.putIfAbsent(p.getUserId(), p.getAlias());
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
        playerRepository.deleteByLeagueId(leagueId);

        userRepository.findAll().forEach(u -> {
            if (u.getWatchedLeagueIdsSafe().remove(leagueId)) {
                userRepository.save(u);
            }
        });

        leagueRepository.delete(league);
    }

    private String normalizeAvatarUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return null;
        }
        String trimmed = rawUrl.trim();
        try {
            URI uri = URI.create(trimmed);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            if ((!"https".equals(scheme) && !"http".equals(scheme)) || uri.getHost() == null) {
                throw new IllegalArgumentException("Avatar musi być prawidłowym adresem URL (http/https).");
            }
            return trimmed;
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Avatar musi być prawidłowym adresem URL (http/https).");
        }
    }

    private void clearDomainCaches() {
        for (String name : List.of("playersCache", "seasonById", "seasonByCode", "leagueIdBySeason", "liveResponse", "stats", "teamStats")) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) cache.clear();
        }
    }
}
