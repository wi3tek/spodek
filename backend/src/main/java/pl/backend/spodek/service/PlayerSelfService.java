package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.RestDtos.MyPlayerLeagueBadge;
import pl.backend.spodek.dto.RestDtos.MyPlayerResponse;
import pl.backend.spodek.dto.RestDtos.MyPlayersOverviewResponse;
import pl.backend.spodek.dto.RestDtos.SelfPlayerUpsertRequest;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;

import java.math.BigDecimal;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class PlayerSelfService {

    private static final int MAX_OWN_PLAYERS = 1;

    private final PlayerRepository playerRepository;
    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final PlayerRatingHistoryRepository ratingHistoryRepository;
    private final UserRepository userRepository;
    private final LeagueAccessService accessService;
    private final AdminService adminService;
    private final SupportService supportService;
    private final AliasPolicyService aliasPolicyService;
    private final GuestManagementService guestManagementService;

    public MyPlayersOverviewResponse getMyPlayersOverview() {
        AppUser currentUser = accessService.getCurrentUser();

        List<Player> players = playerRepository.findByUserId(currentUser.getId()).stream()
                .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                .toList();

        List<MyPlayerResponse> summaries = players.stream()
                .map(this::buildSummary)
                .toList();

        boolean canCreateMore = players.isEmpty();
        return new MyPlayersOverviewResponse(
                MAX_OWN_PLAYERS,
                guestManagementService.isUnlimitedGuests(currentUser),
                canCreateMore,
                currentUser.getEffectivePlan(),
                guestManagementService.resolveMaxManagedGuests(currentUser),
                guestManagementService.countManagedNonInherited(currentUser.getId()),
                guestManagementService.countInherited(currentUser.getId()),
                summaries
        );
    }

    @CacheEvict(value = { "playersCache", "liveResponse", "stats", "teamStats", "playerProfileStats" }, allEntries = true)
    public MyPlayerResponse createMyPlayer(SelfPlayerUpsertRequest request) {
        AppUser currentUser = accessService.getCurrentUser();
        if (playerRepository.countByUserId(currentUser.getId()) >= MAX_OWN_PLAYERS) {
            throw new IllegalStateException("Masz już swój profil gracza. Konto może mieć tylko jeden profil.");
        }

        String cleanAlias = InputSanitizer.trimBounded(request.alias(), "Ksywka gracza", AliasPolicyService.MAX_ALIAS_LENGTH, true);
        String cleanImageUrl = InputSanitizer.normalizeHttpUrl(request.imageUrl(), "URL avatara gracza", 1024);

        Player player = new Player();
        player.setAlias(cleanAlias);
        player.syncAliasNormalized();
        player.setImageUrl(cleanImageUrl);
        player.setLeagueId(null);
        player.setUserId(currentUser.getId());
        aliasPolicyService.assertGlobalAliasFree(cleanAlias, currentUser.getId());

        Player saved = playerRepository.save(player);
        aliasPolicyService.syncUserName(currentUser, cleanAlias);

        if (!currentUser.isOnboardingDone() || currentUser.hasLegacyPlayerRole()) {
            if (currentUser.hasLegacyPlayerRole()) {
                currentUser.setRole(AppUser.ROLE_USER);
            }
            currentUser.setOnboardingCompleted(true);
            userRepository.save(currentUser);
            supportService.evictUserDetailsCache(currentUser);
        }

        log.info("🎮 Użytkownik {} utworzył własnego gracza '{}' ({})", currentUser.getEmail(), saved.getAlias(), saved.getId());
        return buildSummary(saved);
    }

    @CacheEvict(value = { "playersCache", "liveResponse", "stats", "teamStats", "playerProfileStats" }, allEntries = true)
    public MyPlayerResponse updateMyPlayer(String playerId, SelfPlayerUpsertRequest request) {
        AppUser currentUser = accessService.getCurrentUser();
        Player existing = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

        if (!currentUser.getId().equals(existing.getUserId()) && !accessService.isAdmin(currentUser)) {
            throw new AccessDeniedException("Możesz edytować wyłącznie własnego gracza");
        }

        String cleanAlias = InputSanitizer.trimBounded(request.alias(), "Ksywka gracza", AliasPolicyService.MAX_ALIAS_LENGTH, true);
        String cleanImageUrl = InputSanitizer.normalizeHttpUrl(request.imageUrl(), "URL avatara gracza", 1024);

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
            adminService.assertAliasUnique(cleanAlias, existing);
            existing.setAlias(cleanAlias);
            existing.syncAliasNormalized();
            existing.setImageUrl(cleanImageUrl);
            existing.setLeagueId(null);
            saved = playerRepository.save(existing);
        }
        return buildSummary(saved);
    }

    private MyPlayerResponse buildSummary(Player player) {
        List<Match> allMatches = matchRepository.findByPlayerInvolvement(player.getId());
        long totalMatchesCount = allMatches.size();
        int wins = 0;
        int draws = 0;
        int losses = 0;
        int goals = 0;
        int assists = 0;

        Map<String, Long> matchesPerLeague = new LinkedHashMap<>();

        for (Match m : allMatches) {
            if (m.getLeagueId() != null && !m.getLeagueId().isBlank()) {
                matchesPerLeague.merge(m.getLeagueId(), 1L, Long::sum);
            }
            if (!m.isFinished()) {
                continue;
            }
            MatchSideResult view = extractPlayerSideResult(m, player.getId());
            if (view == null) {
                continue;
            }
            goals += view.stats().getGoals();
            assists += view.stats().getAssists();
            if (view.scored() > view.conceded()) {
                wins++;
            } else if (view.scored() == view.conceded()) {
                draws++;
            } else {
                losses++;
            }
        }

        Map<String, String> leagueNames = matchesPerLeague.isEmpty()
                ? Map.of()
                : leagueRepository.findAllById(matchesPerLeague.keySet()).stream()
                        .collect(Collectors.toMap(League::getId, League::getName, (a, b) -> a));

        Map<String, List<PlayerRatingHistory>> ratingHistoryByLeague = matchesPerLeague.isEmpty()
                ? Map.of()
                : ratingHistoryRepository.findByLeagueIdInAndPlayerIdOrderByLastMatchAtAsc(
                        matchesPerLeague.keySet(), player.getId()).stream()
                        .filter(r -> r.getLeagueId() != null)
                        .collect(Collectors.groupingBy(PlayerRatingHistory::getLeagueId));

        List<MyPlayerLeagueBadge> leagueBadges = matchesPerLeague.entrySet().stream()
                .map(entry -> {
                    String lId = entry.getKey();
                    List<PlayerRatingHistory> playerLeagueHist = ratingHistoryByLeague.getOrDefault(lId, List.of());
                    List<PlayerRatingHistory> hist2v2 = playerLeagueHist.stream()
                            .filter(r -> "TWO_VS_TWO".equals(r.getEffectiveMatchFormat()))
                            .toList();
                    List<PlayerRatingHistory> hist1v1 = playerLeagueHist.stream()
                            .filter(r -> "ONE_VS_ONE".equals(r.getEffectiveMatchFormat()))
                            .toList();
                    BigDecimal elo2v2 = hist2v2.isEmpty()
                            ? BigDecimal.valueOf(1000)
                            : hist2v2.getLast().getRatingAfter();
                    BigDecimal elo1v1 = hist1v1.isEmpty()
                            ? BigDecimal.valueOf(1000)
                            : hist1v1.getLast().getRatingAfter();
                    int m2v2 = hist2v2.size();
                    int m1v1 = hist1v1.size();
                    return new MyPlayerLeagueBadge(
                            lId,
                            leagueNames.getOrDefault(lId, "Liga"),
                            entry.getValue(),
                            elo2v2,
                            elo2v2,
                            elo1v1,
                            m2v2,
                            m1v1,
                            m2v2 < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD,
                            m1v1 < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD
                    );
                })
                .sorted(Comparator.comparingLong(MyPlayerLeagueBadge::matchesCount).reversed())
                .toList();

        return new MyPlayerResponse(
                player.getId(),
                player.getAlias(),
                player.getImageUrl(),
                totalMatchesCount,
                wins,
                draws,
                losses,
                goals,
                assists,
                leagueBadges
        );
    }

    private MatchSideResult extractPlayerSideResult(Match m, String playerId) {
        if (m.getHomeSide() != null && m.getHomeSide().getPlayers() != null && m.getAwaySide() != null) {
            for (Match.PlayerStats ps : m.getHomeSide().getPlayers()) {
                if (playerId.equals(ps.getPlayerId())) {
                    return new MatchSideResult(ps, m.getHomeSide().getGoals(), m.getAwaySide().getGoals());
                }
            }
        }
        if (m.getAwaySide() != null && m.getAwaySide().getPlayers() != null && m.getHomeSide() != null) {
            for (Match.PlayerStats ps : m.getAwaySide().getPlayers()) {
                if (playerId.equals(ps.getPlayerId())) {
                    return new MatchSideResult(ps, m.getAwaySide().getGoals(), m.getHomeSide().getGoals());
                }
            }
        }
        return null;
    }

    private record MatchSideResult(Match.PlayerStats stats, int scored, int conceded) {}
}
