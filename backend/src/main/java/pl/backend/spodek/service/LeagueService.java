package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.LeagueViewResponse;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Slf4j
@Service
@RequiredArgsConstructor
public class LeagueService {

    private static final int FREE_MAX_OWNED_LEAGUES = 1;

    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final MatchweekRepository matchweekRepository;
    private final PlayerRepository playerRepository;
    private final UserRepository userRepository;
    private final LeagueAccessService accessService;
    private final CacheManager cacheManager;
    private final MongoTemplate mongoTemplate;

    public List<LeagueViewResponse> getVisibleLeagues() {
        AppUser user = accessService.getCurrentUser();
        Set<String> memberLeagueIds = accessService.getMemberLeagueIds(user.getId());
        Set<String> editorLeagueIds = accessService.getEditorLeagueIds(user.getId());

        List<League> visible = leagueRepository.findAll().stream()
                .filter(league -> accessService.canViewLeague(user, league, memberLeagueIds, editorLeagueIds))
                .sorted(Comparator.comparing(League::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        List<String> visibleIds = visible.stream().map(League::getId).toList();
        Map<String, List<Season>> seasonsByLeague = new HashMap<>();
        Set<String> seasonIdsWithMatches = new HashSet<>();

        if (!visibleIds.isEmpty()) {
            List<Season> seasons = seasonRepository.findByLeagueIdIn(visibleIds);
            for (Season s : seasons) {
                seasonsByLeague.computeIfAbsent(s.getLeagueId(), ignored -> new java.util.ArrayList<>()).add(s);
            }
            List<String> allSeasonIds = seasons.stream().map(Season::getId).toList();
            if (!allSeasonIds.isEmpty()) {
                Query q = new Query(Criteria.where("seasonId").in(allSeasonIds));
                seasonIdsWithMatches.addAll(mongoTemplate.findDistinct(q, "seasonId", Match.class, String.class));
            }
        }

        return visible.stream()
                .map(league -> toViewResponse(
                        league,
                        user,
                        memberLeagueIds,
                        editorLeagueIds,
                        seasonsByLeague.getOrDefault(league.getId(), List.of()),
                        seasonIdsWithMatches
                ))
                .toList();
    }

    public LeagueViewResponse getLeagueById(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.assertCanViewLeague(leagueId);
        Set<String> memberLeagueIds = accessService.getMemberLeagueIds(user.getId());
        Set<String> editorLeagueIds = accessService.getEditorLeagueIds(user.getId());
        List<Season> seasons = seasonRepository.findByLeagueId(leagueId);
        Set<String> seasonIdsWithMatches = getSeasonIdsWithMatches(seasons);
        return toViewResponse(league, user, memberLeagueIds, editorLeagueIds, seasons, seasonIdsWithMatches);
    }

    public LeagueViewResponse createLeague(League league) {
        AppUser user = accessService.getCurrentUser();
        if (!accessService.isPlayerOrAdmin(user)) {
            throw new AccessDeniedException("Twoje konto oczekuje na aktywację lub powiązanie gracza przed utworzeniem ligi.");
        }

        if (!accessService.isProOrAdmin(user) && leagueRepository.countByOwnerId(user.getId()) >= FREE_MAX_OWNED_LEAGUES) {
            throw new IllegalStateException("Plan FREE pozwala utworzyć maksymalnie 1 własną ligę. Poproś administratora o plan PRO.");
        }

        if (league.getStatus() == null || league.getStatus().isBlank()) {
            league.setStatus("ACTIVE");
        }
        league.setOwnerId(user.getId());
        league.setVisibility(League.VISIBILITY_PUBLIC.equalsIgnoreCase(league.getVisibility())
                ? League.VISIBILITY_PUBLIC
                : League.VISIBILITY_PRIVATE);

        League saved = leagueRepository.save(league);
        return toViewResponse(saved, user, Set.of(), Set.of(), List.of(), Set.of());
    }

    public LeagueViewResponse updateLeague(String leagueId, League update) {
        AppUser user = accessService.getCurrentUser();
        League existing = accessService.assertCanManageLeague(leagueId);

        if (update.getName() != null && !update.getName().isBlank()) {
            existing.setName(update.getName().trim());
        }
        if (update.getDescription() != null) {
            existing.setDescription(update.getDescription());
        }
        if (update.getStatus() != null && !update.getStatus().isBlank()) {
            existing.setStatus(update.getStatus());
        }
        if (update.getVisibility() != null && !update.getVisibility().isBlank()) {
            existing.setVisibility(League.VISIBILITY_PUBLIC.equalsIgnoreCase(update.getVisibility())
                    ? League.VISIBILITY_PUBLIC
                    : League.VISIBILITY_PRIVATE);
        }
        if (update.getLogoUrl() != null) {
            existing.setLogoUrl(update.getLogoUrl());
        }

        League saved = leagueRepository.save(existing);
        List<Season> seasons = seasonRepository.findByLeagueId(leagueId);
        return toViewResponse(
                saved,
                user,
                accessService.getMemberLeagueIds(user.getId()),
                accessService.getEditorLeagueIds(user.getId()),
                seasons,
                getSeasonIdsWithMatches(seasons)
        );
    }

    public void deleteLeague(String leagueId) {
        League league = accessService.assertCanManageLeague(leagueId);
        List<Season> seasons = seasonRepository.findByLeagueId(leagueId);

        boolean hasActiveSeason = seasons.stream()
                .anyMatch(s -> !"FINISHED".equalsIgnoreCase(s.getStatus()));
        if (hasActiveSeason) {
            throw new IllegalStateException("Nie można usunąć ligi, ponieważ posiada niezakończone sezony.");
        }

        Set<String> seasonIdsWithMatches = getSeasonIdsWithMatches(seasons);
        if (!seasonIdsWithMatches.isEmpty()) {
            throw new IllegalStateException("Nie można usunąć ligi, ponieważ w jej sezonach rozegrano mecze.");
        }

        if (!seasons.isEmpty()) {
            List<String> seasonIds = seasons.stream().map(Season::getId).toList();
            matchweekRepository.deleteBySeasonIdIn(seasonIds);
            seasonRepository.deleteAll(seasons);
        }

        playerRepository.deleteByLeagueId(leagueId);
        clearPlayersAndStatsCaches();

        userRepository.findAll().forEach(u -> {
            if (u.getWatchedLeagueIdsSafe().remove(leagueId)) {
                userRepository.save(u);
            }
        });

        leagueRepository.delete(league);
        log.info("🗑️ Usunięto ligę {} wraz z {} pustymi sezonami.", leagueId, seasons.size());
    }

    public Set<String> watchLeague(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.getLeagueOrThrow(leagueId);
        if (!League.VISIBILITY_PUBLIC.equals(league.getEffectiveVisibility())
                && !accessService.canManageLeague(user, league)) {
            throw new AccessDeniedException("Możesz obserwować wyłącznie ligi publiczne");
        }
        user.getWatchedLeagueIdsSafe().add(leagueId);
        userRepository.save(user);
        return user.getWatchedLeagueIdsSafe();
    }

    public Set<String> unwatchLeague(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        user.getWatchedLeagueIdsSafe().remove(leagueId);
        userRepository.save(user);
        return user.getWatchedLeagueIdsSafe();
    }

    private Set<String> getSeasonIdsWithMatches(List<Season> seasons) {
        if (seasons.isEmpty()) return Set.of();
        List<String> seasonIds = seasons.stream().map(Season::getId).toList();
        Query q = new Query(Criteria.where("seasonId").in(seasonIds));
        return new HashSet<>(mongoTemplate.findDistinct(q, "seasonId", Match.class, String.class));
    }

    private LeagueViewResponse toViewResponse(
            League league,
            AppUser user,
            Set<String> memberLeagueIds,
            Set<String> editorLeagueIds,
            List<Season> seasons,
            Set<String> seasonIdsWithMatches
    ) {
        boolean isOwner = user.getId().equals(league.getOwnerId());
        boolean canManage = accessService.canManageLeague(user, league);
        boolean isMember = memberLeagueIds.contains(league.getId());
        boolean isEditor = editorLeagueIds.contains(league.getId());
        boolean isWatched = user.getWatchedLeagueIdsSafe().contains(league.getId());
        boolean canDelete = canManage
                && seasons.stream().allMatch(s -> "FINISHED".equalsIgnoreCase(s.getStatus()) && !seasonIdsWithMatches.contains(s.getId()));

        return new LeagueViewResponse(
                league.getId(),
                league.getName(),
                league.getStatus(),
                league.getDescription(),
                league.getType(),
                league.getLogoUrl(),
                league.getOwnerId(),
                league.getEffectiveVisibility(),
                isWatched,
                isOwner,
                isMember,
                isEditor,
                canManage,
                canDelete,
                league.getCreatedAt()
        );
    }

    private void clearPlayersAndStatsCaches() {
        for (String name : List.of("playersCache", "seasonById", "seasonByCode", "leagueIdBySeason", "liveResponse", "stats", "teamStats")) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) cache.clear();
        }
    }
}
