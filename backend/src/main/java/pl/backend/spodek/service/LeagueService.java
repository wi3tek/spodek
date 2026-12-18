package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.bson.Document;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.aggregation.AggregationResults;
import org.springframework.data.mongodb.core.aggregation.ArrayOperators;
import org.springframework.data.mongodb.core.aggregation.ConditionalOperators;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.dto.LeaguePlayerDtos.LeagueAddablePlayerDto;
import pl.backend.spodek.dto.LeaguePlayerDtos.LeaguePlayerEntry;
import pl.backend.spodek.dto.LeaguePlayerDtos.PagedResponse;
import pl.backend.spodek.dto.LeaguePlayerDtos.SharedLeaguePreview;
import pl.backend.spodek.dto.LeagueViewResponse;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.SportType;
import pl.backend.spodek.repository.FriendshipRepository;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.LeagueTeamAliasRepository;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class LeagueService {

    private static final int MAX_PLAYERS_PAGE_SIZE = 500;
    private static final int SHARE_CODE_LENGTH = 8;
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Pattern SHARE_CODE_PATTERN = Pattern.compile("^[A-Z0-9]{6,12}$");
    private static final SecureRandom RANDOM = new SecureRandom();

    private static final String FIELD_LEAGUE_ID = "leagueId";
    private static final String FIELD_SEASON_ID = "seasonId";
    private static final String FIELD_LAST_MATCH_AT = "lastMatchAt";

    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final MatchRepository matchRepository;
    private final MatchweekRepository matchweekRepository;
    private final PlayerRepository playerRepository;
    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;
    private final LeagueTeamAliasRepository leagueTeamAliasRepository;
    private final LeaguePlayerAliasRepository leaguePlayerAliasRepository;
    private final LeaguePlayerAliasService leaguePlayerAliasService;
    private final AliasPolicyService aliasPolicyService;
    private final LeagueAccessService accessService;
    private final CacheManager cacheManager;
    private final MongoTemplate mongoTemplate;
    private final LimitsProperties limitsProperties;

    public List<LeagueViewResponse> getVisibleLeagues() {
        AppUser user = accessService.getCurrentUser();
        Set<String> memberLeagueIds = accessService.getMemberLeagueIds(user.getId());
        Set<String> playedLeagueIds = accessService.getPlayedLeagueIds(user.getId());
        Set<String> editorLeagueIds = accessService.getEditorLeagueIds(user.getId());

        Set<String> candidateLeagueIds = new LinkedHashSet<>(user.getWatchedLeagueIdsSafe());
        candidateLeagueIds.addAll(memberLeagueIds);
        candidateLeagueIds.addAll(editorLeagueIds);

        List<Criteria> visibilityOrCriteria = new ArrayList<>();
        visibilityOrCriteria.add(Criteria.where("visibility").regex("^PUBLIC$", "i"));
        if (user.getId() != null && !user.getId().isBlank()) {
            visibilityOrCriteria.add(Criteria.where("ownerId").is(user.getId()));
        }
        if (!candidateLeagueIds.isEmpty()) {
            visibilityOrCriteria.add(Criteria.where("_id").in(candidateLeagueIds));
        }
        Query visibleQuery = new Query(new Criteria().orOperator(visibilityOrCriteria));

        List<League> visibleRaw = mongoTemplate.find(visibleQuery, League.class).stream()
                .filter(league -> accessService.canViewLeague(user, league, memberLeagueIds, editorLeagueIds))
                .toList();

        Map<String, LocalDateTime> effectiveLastMatchMap = resolveEffectiveLastMatchMap(visibleRaw);

        Comparator<League> byLastMatchThenCreated = Comparator
                .comparing((League l) -> effectiveLastMatchMap.get(l.getId()), Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(League::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()));

        List<League> visible = visibleRaw.stream()
                .sorted(byLastMatchThenCreated)
                .toList();

        List<String> visibleIds = visible.stream().map(League::getId).toList();
        Map<String, List<Season>> seasonsByLeague = new HashMap<>();
        Set<String> seasonIdsWithMatches = new HashSet<>();
        Set<String> manageableLeagueIds = visible.stream()
                .filter( l -> accessService.canManageLeague( user, l ) )
                .map( League::getId )
                .collect( Collectors.toSet() );

        if (!visibleIds.isEmpty()) {
            List<Season> seasons = seasonRepository.findByLeagueIdIn(visibleIds);
            for (Season s : seasons) {
                seasonsByLeague.computeIfAbsent(s.getLeagueId(), ignored -> new ArrayList<>()).add(s);
            }
            List<String> deletableCandidateSeasonIds = seasons.stream()
                    .filter( s -> manageableLeagueIds.contains( s.getLeagueId() ) )
                    .filter( s -> "FINISHED".equalsIgnoreCase( s.getStatus() ) )
                    .map( Season::getId )
                    .toList();
            if (!deletableCandidateSeasonIds.isEmpty()) {
                Query q = new Query( Criteria.where(FIELD_SEASON_ID).in(deletableCandidateSeasonIds));
                seasonIdsWithMatches.addAll(mongoTemplate.findDistinct(q, FIELD_SEASON_ID, Match.class, String.class));
            }
        }

        List<League> relevantForPlans = visible.stream()
                .filter( l -> manageableLeagueIds.contains( l.getId() )
                        || memberLeagueIds.contains( l.getId() )
                        || editorLeagueIds.contains( l.getId() ) )
                .toList();
        Map<String, String> ownerPlans = resolveOwnerPlans(relevantForPlans, user);

        return visible.stream()
                .map(league -> toViewResponse(
                        league,
                        user,
                        memberLeagueIds,
                        playedLeagueIds,
                        editorLeagueIds,
                        seasonsByLeague.getOrDefault(league.getId(), List.of()),
                        seasonIdsWithMatches,
                        effectiveLastMatchMap.get(league.getId()),
                        ownerPlans.getOrDefault(league.getOwnerId(), AppUser.PLAN_FREE),
                        0L
                ))
                .toList();
    }

    public LeagueViewResponse getLeagueById(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.assertCanViewLeague(user, leagueId);
        return buildSingleLeagueResponse(league, user);
    }

    public SharedLeaguePreview getSharedLeaguePreview(String shareCode) {
        String normalized = normalizeShareCode(shareCode);
        League league = leagueRepository.findByShareCodeIgnoreCase(normalized)
                .orElseThrow(() -> new NoSuchElementException("Nie znaleziono ligi o kodzie: " + normalized));

        boolean isPublic = League.VISIBILITY_PUBLIC.equals(league.getEffectiveVisibility());
        LocalDateTime effectiveLastMatchAt = isPublic
                ? resolveEffectiveLastMatchMap(List.of(league)).get(league.getId())
                : null;
        return new SharedLeaguePreview(
                league.getId(),
                league.getName(),
                isPublic ? league.getDescription() : null,
                league.getLogoUrl(),
                league.getEffectiveVisibility(),
                league.getShareCode(),
                effectiveLastMatchAt
        );
    }

    public LeagueViewResponse followLeagueByShareCode(String shareCode) {
        AppUser user = accessService.getCurrentUser();
        String normalized = normalizeShareCode(shareCode);
        League league = leagueRepository.findByShareCodeIgnoreCase(normalized)
                .orElseThrow(() -> new NoSuchElementException("Nie znaleziono ligi o kodzie: " + normalized));

        if (!user.getId().equals(league.getOwnerId())) {
            user.getWatchedLeagueIdsSafe().add(league.getId());
            userRepository.save(user);
        }

        return getLeagueById(league.getId());
    }

    public LeagueViewResponse regenerateShareCode(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.assertCanManageLeague(leagueId);
        league.setShareCode(generateUniqueShareCode());
        League saved = leagueRepository.save(league);
        return buildSingleLeagueResponse(saved, user);
    }

    public PagedResponse<LeaguePlayerEntry> getLeaguePlayers(String leagueId, int page, int size) {
        return getLeaguePlayers(leagueId, page, size, "LAST_MATCH");
    }

    public PagedResponse<LeaguePlayerEntry> getLeaguePlayers(String leagueId, int page, int size, String sort) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.assertCanViewLeague(user, leagueId);
        boolean canManage = accessService.canManageLeague(user, league);

        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), MAX_PLAYERS_PAGE_SIZE);

        Map<String, PlayerMatchSummary> statsByPlayer = aggregatePlayerStatsInLeague(leagueId);
        Set<String> leaguePlayerIds = new LinkedHashSet<>(league.getRosterPlayerIdsSafe());
        leaguePlayerIds.addAll(statsByPlayer.keySet());

        Map<String, Friendship> friendshipByOtherUser = new HashMap<>();
        for (Friendship f : friendshipRepository.findByRequesterIdOrRecipientId(user.getId(), user.getId())) {
            String otherId = user.getId().equals(f.getRequesterId()) ? f.getRecipientId() : f.getRequesterId();
            friendshipByOtherUser.put(otherId, f);
        }

        List<Player> candidates = leaguePlayerIds.isEmpty()
                ? List.of()
                : playerRepository.findAllById(leaguePlayerIds);
        Set<String> managerIds = candidates.stream()
                .map(Player::getManagedByUserId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        Map<String, String> managerAliases = managerIds.isEmpty()
                ? Map.of()
                : userRepository.findAllById(managerIds).stream()
                        .collect(Collectors.toMap(AppUser::getId, u -> Objects.toString(u.getName(), ""), (a, b) -> a));
        Map<String, String> leagueAliases = leaguePlayerAliasService.getAliases(leagueId);

        List<LeaguePlayerEntry> allEntries = candidates.stream()
                .map(p -> {
                    PlayerMatchSummary summary = statsByPlayer.get(p.getId());
                    long matchesCount = summary != null ? summary.matchesCount() : 0L;
                    LocalDateTime lastMatchAt = summary != null ? summary.lastMatchAt() : null;
                    String targetUserId = p.getUserId();
                    boolean verifiedAccount = targetUserId != null && !targetUserId.isBlank();
                    boolean isOtherAccount = verifiedAccount && !user.getId().equals(targetUserId);

                    String friendshipStatus = null;
                    String friendshipId = null;
                    if (isOtherAccount) {
                        Friendship rel = friendshipByOtherUser.get(targetUserId);
                        if (rel != null) {
                            friendshipId = rel.getId();
                            if (Friendship.STATUS_ACCEPTED.equals(rel.getStatus())) {
                                friendshipStatus = "ACCEPTED";
                            } else if (user.getId().equals(rel.getRequesterId())) {
                                friendshipStatus = "PENDING_SENT";
                            } else {
                                friendshipStatus = "PENDING_RECEIVED";
                            }
                        }
                    }

                    String managerId = p.getManagedByUserId();
                    String managedByAlias = (managerId != null && !managerId.isBlank())
                            ? managerAliases.get(managerId)
                            : null;

                    return new LeaguePlayerEntry(
                            p.getId(),
                            leagueAliases.getOrDefault(p.getId(), p.getAlias()),
                            p.getImageUrl(),
                            null,
                            canManage ? p.getUserId() : null,
                            true,
                            matchesCount,
                            lastMatchAt,
                            friendshipStatus,
                            friendshipId,
                            isOtherAccount && friendshipStatus == null,
                            leagueAliases.get(p.getId()),
                            canManage || (user.getId() != null && user.getId().equals(targetUserId)),
                            verifiedAccount,
                            managedByAlias,
                            p.isInheritedGuest(),
                            p.getAlias()
                    );
                })
                .sorted("MATCHES_COUNT".equalsIgnoreCase(sort)
                        ? Comparator
                                .comparingLong(LeaguePlayerEntry::matchesCount).reversed()
                                .thenComparing(LeaguePlayerEntry::lastMatchAt, Comparator.nullsLast(Comparator.reverseOrder()))
                                .thenComparing(e -> e.alias() != null ? e.alias().toLowerCase() : "")
                        : Comparator
                                .comparing(LeaguePlayerEntry::lastMatchAt, Comparator.nullsLast(Comparator.reverseOrder()))
                                .thenComparing(Comparator.comparingLong(LeaguePlayerEntry::matchesCount).reversed())
                                .thenComparing(e -> e.alias() != null ? e.alias().toLowerCase() : ""))
                .toList();

        long totalElements = allEntries.size();
        int totalPages = (int) Math.ceil((double) totalElements / safeSize);
        int fromIndex = Math.min(safePage * safeSize, allEntries.size());
        int toIndex = Math.min(fromIndex + safeSize, allEntries.size());

        return new PagedResponse<>(
                allEntries.subList(fromIndex, toIndex),
                safePage,
                safeSize,
                totalElements,
                totalPages
        );
    }

    public List<LeagueAddablePlayerDto> searchAddablePlayers(String leagueId, String rawQuery) {
        AppUser currentUser = accessService.getCurrentUser();
        League league = accessService.getLeagueOrThrow(leagueId);
        assertCanManageOrEditLeague(currentUser, league);

        String query = rawQuery == null ? "" : rawQuery.trim();
        String queryLower = query.toLowerCase(Locale.ROOT);

        Set<String> inLeaguePlayerIds = new LinkedHashSet<>(league.getRosterPlayerIdsSafe());
        inLeaguePlayerIds.addAll(aggregatePlayerStatsInLeague(leagueId).keySet());
        Map<String, String> leagueAliases = leaguePlayerAliasService.getAliases(leagueId);
        Set<String> takenNormalizedAliases = leaguePlayerAliasService.getEffectiveNormalizedAliases(leagueId);

        if (query.length() < 2) {
            return playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUser.getId()).stream()
                    .filter(p -> !inLeaguePlayerIds.contains(p.getId()))
                    .map(p -> new LeagueAddablePlayerDto(
                            "GUEST",
                            p.getId(),
                            null,
                            p.getAlias(),
                            leagueAliases.get(p.getId()),
                            currentUser.getName(),
                            false,
                            p.getAlias() != null && takenNormalizedAliases.contains(Player.normalizeAlias(p.getAlias()))
                    ))
                    .sorted(Comparator.comparing(d -> d.name() != null ? d.name().toLowerCase(Locale.ROOT) : ""))
                    .limit(20)
                    .toList();
        }

        Set<String> friendIds = new LinkedHashSet<>();
        for (Friendship f : friendshipRepository.findByRequesterIdOrRecipientId(currentUser.getId(), currentUser.getId())) {
            if (Friendship.STATUS_ACCEPTED.equals(f.getStatus())) {
                String otherId = currentUser.getId().equals(f.getRequesterId()) ? f.getRecipientId() : f.getRequesterId();
                if (otherId != null && !otherId.isBlank()) {
                    friendIds.add(otherId);
                }
            }
        }

        Map<String, AppUser> candidateUsersById = new LinkedHashMap<>();
        if (!accessService.isAdmin(currentUser)) {
            candidateUsersById.put(currentUser.getId(), currentUser);
        }
        if (!friendIds.isEmpty()) {
            userRepository.findAllById(friendIds).stream()
                    .filter(u -> !accessService.isAdmin(u))
                    .forEach(u -> candidateUsersById.put(u.getId(), u));
        }
        userRepository.findTop20ByNameContainingIgnoreCase(query).stream()
                .filter(u -> !accessService.isAdmin(u))
                .forEach(u -> candidateUsersById.putIfAbsent(u.getId(), u));

        Set<String> aliasMatchedUserIds = new LinkedHashSet<>();
        playerRepository.findTop20ByAliasNormalizedContainingAndUserIdIsNotNull(queryLower)
                .forEach(p -> {
                    if (p.getUserId() != null) {
                        aliasMatchedUserIds.add(p.getUserId());
                    }
                });
        aliasMatchedUserIds.removeAll(candidateUsersById.keySet());
        if (!aliasMatchedUserIds.isEmpty()) {
            userRepository.findAllById(aliasMatchedUserIds).stream()
                    .filter(u -> !accessService.isAdmin(u))
                    .forEach(u -> candidateUsersById.putIfAbsent(u.getId(), u));
        }

        Map<String, Player> playerByUserId = candidateUsersById.isEmpty()
                ? Map.of()
                : playerRepository.findByUserIdIn(candidateUsersById.keySet()).stream()
                        .filter(p -> p.getUserId() != null)
                        .collect(Collectors.toMap(Player::getUserId, p -> p, (a, b) -> a));

        List<LeagueAddablePlayerDto> results = new ArrayList<>();
        for (AppUser u : candidateUsersById.values()) {
            Player p = playerByUserId.get(u.getId());
            boolean alreadyInLeague = p != null && inLeaguePlayerIds.contains(p.getId());
            boolean isSelf = currentUser.getId() != null && currentUser.getId().equals(u.getId());
            if (!u.isAllowLeagueAutoAdd() && !alreadyInLeague && !isSelf) {
                continue;
            }
            String leagueAlias = (alreadyInLeague && p != null) ? leagueAliases.get(p.getId()) : null;
            boolean matches = matchesQuery(u.getName(), queryLower)
                    || (p != null && matchesQuery(p.getAlias(), queryLower))
                    || (leagueAlias != null && matchesQuery(leagueAlias, queryLower));
            if (!matches) {
                continue;
            }
            String effectiveGlobalName = (p != null && p.getAlias() != null && !p.getAlias().isBlank())
                    ? p.getAlias()
                    : u.getName();
            boolean nameConflict = !alreadyInLeague
                    && effectiveGlobalName != null
                    && takenNormalizedAliases.contains(Player.normalizeAlias(effectiveGlobalName));
            results.add(new LeagueAddablePlayerDto(
                    "USER",
                    p != null ? p.getId() : null,
                    u.getId(),
                    u.getName(),
                    leagueAlias,
                    null,
                    alreadyInLeague,
                    nameConflict
            ));
        }

        List<Player> matchedGuests = playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUser.getId()).stream()
                .filter(p -> matchesQuery(p.getAlias(), queryLower)
                        || (inLeaguePlayerIds.contains(p.getId()) && matchesQuery(leagueAliases.get(p.getId()), queryLower)))
                .toList();

        for (Player g : matchedGuests) {
            boolean alreadyInLeague = inLeaguePlayerIds.contains(g.getId());
            String leagueAlias = alreadyInLeague ? leagueAliases.get(g.getId()) : null;
            boolean nameConflict = !alreadyInLeague
                    && g.getAlias() != null
                    && takenNormalizedAliases.contains(Player.normalizeAlias(g.getAlias()));
            results.add(new LeagueAddablePlayerDto(
                    "GUEST",
                    g.getId(),
                    null,
                    g.getAlias(),
                    leagueAlias,
                    currentUser.getName(),
                    alreadyInLeague,
                    nameConflict
            ));
        }

        return results.stream()
                .sorted(Comparator
                        .comparing(LeagueAddablePlayerDto::alreadyInLeague)
                        .thenComparing(d -> d.name() != null ? d.name().toLowerCase(Locale.ROOT) : ""))
                .limit(20)
                .toList();
    }

    public Player addPlayerToRoster(String leagueId, String playerId, String rawLeagueAlias) {
        AppUser currentUser = accessService.getCurrentUser();
        League league = accessService.getLeagueOrThrow(leagueId);
        assertCanManageOrEditLeague(currentUser, league);

        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje: " + playerId));
        if (player.getUserId() != null && !player.getUserId().isBlank()) {
            throw new IllegalArgumentException("Tylko profile gości mogą zostać dodane tym endpointem.");
        }

        Set<String> allowedManagerIds = resolveAllowedGuestManagerIds(currentUser, league);
        if (player.getManagedByUserId() == null || !allowedManagerIds.contains(player.getManagedByUserId())) {
            throw new AccessDeniedException("Brak uprawnień do dodania tego gościa do ligi.");
        }

        String validatedAlias = leaguePlayerAliasService.validateAvailableAlias(leagueId, player.getId(), rawLeagueAlias);
        boolean alreadyInRoster = league.getRosterPlayerIdsSafe().contains(player.getId());
        if (!alreadyInRoster && validatedAlias == null) {
            String existingLeagueAlias = leaguePlayerAliasService.getAliases(leagueId).get(player.getId());
            String effectiveAlias = (existingLeagueAlias != null && !existingLeagueAlias.isBlank())
                    ? existingLeagueAlias
                    : player.getAlias();
            leaguePlayerAliasService.assertAliasAvailableInLeague(leagueId, player.getId(), effectiveAlias);
        }
        if (alreadyInRoster) {
            if (validatedAlias != null) {
                leaguePlayerAliasService.applyAliasOnRosterAdd(leagueId, player.getId(), validatedAlias);
                return player.copyWithAlias(validatedAlias);
            }
            String currentLeagueAlias = leaguePlayerAliasService.getAliases(leagueId).get(player.getId());
            return currentLeagueAlias != null ? player.copyWithAlias(currentLeagueAlias) : player;
        }

        accessService.assertNewRosterAddition(league, currentUser);
        if (league.getRosterPlayerIdsSafe().add(player.getId())) {
            leagueRepository.save(league);
        }
        if (validatedAlias != null) {
            leaguePlayerAliasService.applyAliasOnRosterAdd(leagueId, player.getId(), validatedAlias);
            return player.copyWithAlias(validatedAlias);
        }
        String currentLeagueAlias = leaguePlayerAliasService.getAliases(leagueId).get(player.getId());
        return currentLeagueAlias != null ? player.copyWithAlias(currentLeagueAlias) : player;
    }

    private Set<String> resolveAllowedGuestManagerIds(AppUser currentUser, League league) {
        return accessService.resolveAllowedGuestManagerIds(currentUser, league);
    }

    public Player addUserToRoster(String leagueId, String userId) {
        return addUserToRoster(leagueId, userId, null);
    }

    public Player addUserToRoster(String leagueId, String userId, String rawLeagueAlias) {
        AppUser currentUser = accessService.getCurrentUser();
        League league = accessService.getLeagueOrThrow(leagueId);
        assertCanManageOrEditLeague(currentUser, league);

        AppUser targetUser = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("Użytkownik nie istnieje"));
        if (accessService.isAdmin(targetUser)) {
            throw new IllegalArgumentException("Konto administratora nie może zostać dodane do składu ligi.");
        }

        Player existingPlayer = playerRepository.findFirstByUserId(targetUser.getId()).orElse(null);
        boolean isSelf = currentUser.getId() != null && currentUser.getId().equals(targetUser.getId());
        boolean alreadyInLeague = existingPlayer != null
                && (league.getRosterPlayerIdsSafe().contains(existingPlayer.getId())
                        || hasPlayerPlayedInLeague(leagueId, existingPlayer.getId()));
        if (!targetUser.isAllowLeagueAutoAdd() && !isSelf && !alreadyInLeague) {
            throw new IllegalStateException("Ten gracz wyłączył możliwość automatycznego dodawania do lig przez innych organizatorów.");
        }

        String existingPlayerId = existingPlayer != null ? existingPlayer.getId() : null;
        String validatedAlias = leaguePlayerAliasService.validateAvailableAlias(
                leagueId,
                existingPlayerId,
                rawLeagueAlias
        );
        boolean alreadyInRoster = existingPlayer != null && league.getRosterPlayerIdsSafe().contains(existingPlayer.getId());
        if (!alreadyInRoster && validatedAlias == null) {
            String existingLeagueAlias = existingPlayer != null
                    ? leaguePlayerAliasService.getAliases(leagueId).get(existingPlayer.getId())
                    : null;
            String effectiveAlias = (existingLeagueAlias != null && !existingLeagueAlias.isBlank())
                    ? existingLeagueAlias
                    : (existingPlayer != null && existingPlayer.getAlias() != null && !existingPlayer.getAlias().isBlank()
                            ? existingPlayer.getAlias()
                            : targetUser.getName());
            leaguePlayerAliasService.assertAliasAvailableInLeague(leagueId, existingPlayerId, effectiveAlias);
        }

        if (alreadyInRoster) {
            if (validatedAlias != null) {
                leaguePlayerAliasService.applyAliasOnRosterAdd(leagueId, existingPlayer.getId(), validatedAlias);
                return existingPlayer.copyWithAlias(validatedAlias);
            }
            String currentLeagueAlias = leaguePlayerAliasService.getAliases(leagueId).get(existingPlayer.getId());
            return currentLeagueAlias != null ? existingPlayer.copyWithAlias(currentLeagueAlias) : existingPlayer;
        }
        accessService.assertNewRosterAddition(league, currentUser);

        Player player = existingPlayer != null ? existingPlayer : createLazyPlayerForUser(targetUser);
        if (league.getRosterPlayerIdsSafe().add(player.getId())) {
            leagueRepository.save(league);
        }
        if (validatedAlias != null) {
            leaguePlayerAliasService.applyAliasOnRosterAdd(leagueId, player.getId(), validatedAlias);
            return player.copyWithAlias(validatedAlias);
        }
        String currentLeagueAlias = leaguePlayerAliasService.getAliases(leagueId).get(player.getId());
        return currentLeagueAlias != null ? player.copyWithAlias(currentLeagueAlias) : player;
    }

    private Player createLazyPlayerForUser(AppUser targetUser) {
        String baseAlias = (targetUser.getName() != null && !targetUser.getName().isBlank())
                ? targetUser.getName()
                : "Gracz";
        String alias = aliasPolicyService.isGlobalAliasFree(baseAlias, targetUser.getId())
                ? aliasPolicyService.validateAlias(baseAlias)
                : aliasPolicyService.resolveUniqueAlias(baseAlias, targetUser.getId());

        String safeAvatar = null;
        if (targetUser.getAvatarUrl() != null && !targetUser.getAvatarUrl().isBlank()) {
            try {
                safeAvatar = InputSanitizer.normalizeHttpUrl(targetUser.getAvatarUrl(), "URL avatara gracza", 1024);
            } catch (IllegalArgumentException ignored) {
                safeAvatar = null;
            }
        }

        Player created = new Player();
        created.setAlias(alias);
        created.syncAliasNormalized();
        created.setImageUrl(safeAvatar);
        created.setLeagueId(null);
        created.setUserId(targetUser.getId());
        created.setInheritedGuest(false);
        Player saved = playerRepository.save(created);

        if (!targetUser.isOnboardingDone() || targetUser.hasLegacyPlayerRole()) {
            if (targetUser.hasLegacyPlayerRole()) {
                targetUser.setRole(AppUser.ROLE_USER);
            }
            targetUser.setOnboardingCompleted(true);
            userRepository.save(targetUser);
            Cache userCache = cacheManager.getCache("userDetailsCache");
            if (userCache != null) {
                if (targetUser.getEmail() != null) userCache.evict(targetUser.getEmail());
                if (targetUser.getName() != null) userCache.evict(targetUser.getName());
            }
        }

        aliasPolicyService.evictAliasCaches();
        log.info("🎮 Leniwie utworzono profil gracza '{}' ({}) dla konta {}", saved.getAlias(), saved.getId(), targetUser.getId());
        return saved;
    }

    private void assertCanManageOrEditLeague(AppUser currentUser, League league) {
        if (accessService.canManageLeague(currentUser, league)
                || accessService.getEditorLeagueIds(currentUser.getId()).contains(league.getId())) {
            return;
        }
        throw new AccessDeniedException("Brak uprawnień do zarządzania składem tej ligi");
    }

    private boolean matchesQuery(String name, String queryLower) {
        if (name == null || name.isBlank()) {
            return false;
        }
        return queryLower.isEmpty() || name.toLowerCase(Locale.ROOT).contains(queryLower);
    }

    private Map<String, LocalDateTime> resolveEffectiveLastMatchMap(List<League> leagues) {
        Map<String, LocalDateTime> result = new HashMap<>();
        List<String> missingIds = new ArrayList<>();

        for (League league : leagues) {
            if (league.getLastMatchAt() != null) {
                result.put(league.getId(), league.getLastMatchAt());
            } else {
                missingIds.add(league.getId());
            }
        }

        if (!missingIds.isEmpty()) {
            Aggregation agg = Aggregation.newAggregation(
                    Aggregation.match(Criteria.where(FIELD_LEAGUE_ID).in(missingIds)),
                    Aggregation.group(FIELD_LEAGUE_ID).max("createdAt").as(FIELD_LAST_MATCH_AT)
            );
            AggregationResults<Document> aggResults = mongoTemplate.aggregate(agg, Match.class, Document.class);
            for (Document doc : aggResults.getMappedResults()) {
                String lId = doc.getString("_id");
                LocalDateTime lastMatchAt = extractLocalDateTime(doc.get(FIELD_LAST_MATCH_AT));
                if (lId != null && lastMatchAt != null) {
                    result.put(lId, lastMatchAt);
                }
            }
        }

        return result;
    }

    private Map<String, PlayerMatchSummary> aggregatePlayerStatsInLeague(String leagueId) {
        Aggregation aggregation = Aggregation.newAggregation(
                Aggregation.match(Criteria.where(FIELD_LEAGUE_ID).is(leagueId)),
                Aggregation.project("createdAt")
                        .and(ArrayOperators.ConcatArrays.arrayOf(
                                ConditionalOperators.ifNull("homeSide.players").then(Collections.emptyList())
                        ).concat(
                                ConditionalOperators.ifNull("awaySide.players").then(Collections.emptyList())
                        )).as("allPlayers"),
                Aggregation.unwind("allPlayers"),
                Aggregation.group("allPlayers.playerId")
                        .count().as("matchesCount")
                        .max("createdAt").as(FIELD_LAST_MATCH_AT)
        );

        AggregationResults<Document> results = mongoTemplate.aggregate(aggregation, Match.class, Document.class);
        Map<String, PlayerMatchSummary> map = new HashMap<>();

        for (Document doc : results.getMappedResults()) {
            Object rawId = doc.get("_id");
            if (rawId == null) continue;
            String playerId = rawId.toString();
            long count = doc.get("matchesCount") instanceof Number n ? n.longValue() : 0L;
            LocalDateTime lastMatchAt = extractLocalDateTime(doc.get(FIELD_LAST_MATCH_AT));
            map.put(playerId, new PlayerMatchSummary(count, lastMatchAt));
        }

        return map;
    }

    private LocalDateTime extractLocalDateTime(Object rawDate) {
        if (rawDate instanceof Date d) {
            return LocalDateTime.ofInstant(d.toInstant(), ZoneId.systemDefault());
        }
        if (rawDate instanceof Instant inst) {
            return LocalDateTime.ofInstant(inst, ZoneId.systemDefault());
        }
        if (rawDate instanceof LocalDateTime ldt) {
            return ldt;
        }
        return null;
    }

    private record PlayerMatchSummary(long matchesCount, LocalDateTime lastMatchAt) {}

    public LeagueViewResponse createLeague(League league) {
        AppUser user = accessService.getCurrentUser();
        if (accessService.isAdmin(user)) {
            throw new AccessDeniedException("Techniczne konto administratora nie może tworzyć własnych lig.");
        }
        if (!accessService.canPlayOrOrganize(user)) {
            throw new AccessDeniedException("Twoje konto oczekuje na aktywację przed utworzeniem ligi.");
        }

        int maxOwnedLeagues = limitsProperties.forPlan(user.getEffectivePlan()).maxOwnedLeagues();
        if (leagueRepository.countByOwnerId(user.getId()) >= maxOwnedLeagues) {
            String hint = AppUser.PLAN_FREE.equals(user.getEffectivePlan())
                    ? " Przejdź na plan PRO, aby tworzyć więcej lig."
                    : "";
            throw new IllegalStateException("Osiągnięto limit " + maxOwnedLeagues
                    + " własnych lig w planie " + user.getEffectivePlan() + "." + hint);
        }

        League sanitized = League.builder()
                .name(InputSanitizer.trimBounded(league.getName(), "Nazwa ligi", 80, true))
                .description(InputSanitizer.trimBounded(league.getDescription(), "Opis ligi", 500, false))
                .logoUrl(InputSanitizer.normalizeHttpUrl(league.getLogoUrl(), "Logo ligi", 1024))
                .status("ACTIVE")
                .type("SEASON")
                .ownerId(user.getId())
                .visibility(League.VISIBILITY_PUBLIC.equalsIgnoreCase(league.getVisibility())
                        ? League.VISIBILITY_PUBLIC
                        : League.VISIBILITY_PRIVATE)
                .shareCode(generateUniqueShareCode())
                .sportType(resolveSportTypeOrNull(league.getSportType()))
                .build();

        League saved = leagueRepository.save(sanitized);
        return toViewResponse(saved, user, Set.of(), Set.of(), Set.of(), List.of(), Set.of(), saved.getLastMatchAt(), user.getEffectivePlan(), 0L);
    }

    public LeagueViewResponse updateLeague(String leagueId, League update) {
        AppUser user = accessService.getCurrentUser();
        League existing = accessService.assertCanManageLeague(leagueId);

        if (update.getName() != null && !update.getName().isBlank()) {
            existing.setName(InputSanitizer.trimBounded(update.getName(), "Nazwa ligi", 80, true));
        }
        if (update.getDescription() != null) {
            existing.setDescription(InputSanitizer.trimBounded(update.getDescription(), "Opis ligi", 500, false));
        }
        if (update.getStatus() != null && !update.getStatus().isBlank()) {
            String nextStatus = update.getStatus().trim().toUpperCase(Locale.ROOT);
            if ("ACTIVE".equals(nextStatus) || "FINISHED".equals(nextStatus) || "ARCHIVED".equals(nextStatus)) {
                existing.setStatus(nextStatus);
            }
        }
        if (update.getVisibility() != null && !update.getVisibility().isBlank()) {
            existing.setVisibility(League.VISIBILITY_PUBLIC.equalsIgnoreCase(update.getVisibility())
                    ? League.VISIBILITY_PUBLIC
                    : League.VISIBILITY_PRIVATE);
        }
        if (update.getLogoUrl() != null) {
            existing.setLogoUrl(InputSanitizer.normalizeHttpUrl(update.getLogoUrl(), "Logo ligi", 1024));
        }
        if (update.getSportType() != null && !update.getSportType().isBlank()) {
            existing.setSportType(resolveSportTypeOrNull(update.getSportType()));
        }
        if (existing.getShareCode() == null || existing.getShareCode().isBlank()) {
            existing.setShareCode(generateUniqueShareCode());
        }

        League saved = leagueRepository.save(existing);
        return buildSingleLeagueResponse(saved, user);
    }

    private String resolveSportTypeOrNull(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return SportType.valueOf(raw.trim().toUpperCase(Locale.ROOT)).name();
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Nieznany typ sportu: " + raw.trim());
        }
    }

    private LeagueViewResponse buildSingleLeagueResponse(League league, AppUser user) {
        Set<String> memberLeagueIds = accessService.getMemberLeagueIds(user.getId());
        Set<String> playedLeagueIds = accessService.getPlayedLeagueIds(user.getId());
        Set<String> editorLeagueIds = accessService.getEditorLeagueIds(user.getId());
        List<Season> seasons = seasonRepository.findByLeagueId(league.getId());
        LocalDateTime effectiveLastMatchAt = resolveEffectiveLastMatchMap(List.of(league)).get(league.getId());
        long todayMatchesCount = matchRepository.countByLeagueIdAndCreatedAtGreaterThanEqual(
                league.getId(), LocalDate.now().atStartOfDay());
        String ownerPlan = accessService.resolveOwnerPlan(league, user);
        return toViewResponse(
                league,
                user,
                memberLeagueIds,
                playedLeagueIds,
                editorLeagueIds,
                seasons,
                getSeasonIdsWithMatches(seasons),
                effectiveLastMatchAt,
                ownerPlan,
                todayMatchesCount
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

        leagueTeamAliasRepository.deleteByLeagueId(leagueId);
        leaguePlayerAliasRepository.deleteByLeagueId(leagueId);
        clearPlayersAndStatsCaches();

        mongoTemplate.updateMulti(
                new Query(Criteria.where("watchedLeagueIds").is(leagueId)),
                new Update().pull("watchedLeagueIds", leagueId),
                AppUser.class
        );
        mongoTemplate.updateMulti(
                new Query(Criteria.where("hiddenLeagueIds").is(leagueId)),
                new Update().pull("hiddenLeagueIds", leagueId),
                AppUser.class
        );

        leagueRepository.delete(league);
        log.info("🗑️ Usunięto ligę {} wraz z {} pustymi sezonami.", leagueId, seasons.size());
    }

    public void removePlayerFromRoster(String leagueId, String playerId) {
        League league = accessService.assertCanManageLeague(leagueId);
        if (hasPlayerPlayedInLeague(leagueId, playerId)) {
            throw new IllegalStateException("Nie można usunąć gracza z ligi, ponieważ rozegrał już w niej mecze.");
        }
        if (league.getRosterPlayerIdsSafe().remove(playerId)) {
            leagueRepository.save(league);
            clearPlayersAndStatsCaches();
        }
    }

    public void leaveLeague(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.getLeagueOrThrow(leagueId);
        if (user.getId().equals(league.getOwnerId())) {
            throw new IllegalStateException("Właściciel ligi nie może jej opuścić.");
        }
        Player player = playerRepository.findFirstByUserId(user.getId()).orElse(null);
        if (player != null && hasPlayerPlayedInLeague(leagueId, player.getId())) {
            throw new IllegalStateException("Nie możesz opuścić ligi, w której masz rozegrane mecze. Możesz ją ukryć.");
        }
        if (player != null && league.getRosterPlayerIdsSafe().remove(player.getId())) {
            leagueRepository.save(league);
            clearPlayersAndStatsCaches();
        }
        user.getWatchedLeagueIdsSafe().remove(leagueId);
        user.getHiddenLeagueIdsSafe().remove(leagueId);
        userRepository.save(user);
    }

    public Set<String> hideLeague(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        accessService.assertCanViewLeague(user, leagueId);
        user.getHiddenLeagueIdsSafe().add(leagueId);
        userRepository.save(user);
        return user.getHiddenLeagueIdsSafe();
    }

    public Set<String> unhideLeague(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        user.getHiddenLeagueIdsSafe().remove(leagueId);
        userRepository.save(user);
        return user.getHiddenLeagueIdsSafe();
    }

    private boolean hasPlayerPlayedInLeague(String leagueId, String playerId) {
        if (leagueId == null || leagueId.isBlank() || playerId == null || playerId.isBlank()) {
            return false;
        }
        Query q = new Query(new Criteria().andOperator(
                Criteria.where(FIELD_LEAGUE_ID).is(leagueId),
                new Criteria().orOperator(
                        Criteria.where("homeSide.players.playerId").is(playerId),
                        Criteria.where("awaySide.players.playerId").is(playerId)
                )
        ));
        return mongoTemplate.exists(q, Match.class);
    }

    public Set<String> watchLeague(String leagueId) {
        AppUser user = accessService.getCurrentUser();
        League league = accessService.getLeagueOrThrow(leagueId);
        if (!League.VISIBILITY_PUBLIC.equals(league.getEffectiveVisibility())
                && !accessService.canManageLeague(user, league)) {
            throw new AccessDeniedException("Możesz obserwować wyłącznie ligi publiczne lub dołączyć przez kod udostępniania");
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

    private String normalizeShareCode(String shareCode) {
        if (shareCode == null || shareCode.isBlank()) {
            throw new IllegalArgumentException("Kod ligi nie może być pusty");
        }
        String normalized = shareCode.trim().toUpperCase(Locale.ROOT);
        if (!SHARE_CODE_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException("Nieprawidłowy format kodu ligi");
        }
        return normalized;
    }

    public String generateUniqueShareCode() {
        String code;
        do {
            StringBuilder sb = new StringBuilder(SHARE_CODE_LENGTH);
            for (int i = 0; i < SHARE_CODE_LENGTH; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            code = sb.toString();
        } while (leagueRepository.existsByShareCodeIgnoreCase(code));
        return code;
    }

    private Set<String> getSeasonIdsWithMatches(List<Season> seasons) {
        if (seasons.isEmpty()) return Set.of();
        List<String> seasonIds = seasons.stream().map(Season::getId).toList();
        Query q = new Query(Criteria.where(FIELD_SEASON_ID).in(seasonIds));
        return new HashSet<>(mongoTemplate.findDistinct(q, FIELD_SEASON_ID, Match.class, String.class));
    }

    private Map<String, String> resolveOwnerPlans(List<League> leagues, AppUser currentUser) {
        Set<String> ownerIds = leagues.stream()
                .map(League::getOwnerId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        if (ownerIds.isEmpty()) {
            return Map.of();
        }
        Map<String, String> plans = new HashMap<>();
        if (currentUser != null && currentUser.getId() != null && ownerIds.remove( currentUser.getId() )) {
            plans.put( currentUser.getId(), currentUser.getEffectivePlan() );
        }
        if (!ownerIds.isEmpty()) {
            userRepository.findAllById( ownerIds ).forEach( u -> plans.put( u.getId(), u.getEffectivePlan() ) );
        }
        return plans;
    }

    private LeagueViewResponse toViewResponse(
            League league,
            AppUser user,
            Set<String> memberLeagueIds,
            Set<String> playedLeagueIds,
            Set<String> editorLeagueIds,
            List<Season> seasons,
            Set<String> seasonIdsWithMatches,
            LocalDateTime effectiveLastMatchAt,
            String ownerPlan,
            long todayMatchesCount
    ) {
        boolean isOwner = user.getId().equals(league.getOwnerId());
        boolean canManage = accessService.canManageLeague(user, league);
        boolean isMember = memberLeagueIds.contains(league.getId());
        boolean isEditor = editorLeagueIds.contains(league.getId());
        boolean isWatched = user.getWatchedLeagueIdsSafe().contains(league.getId());
        boolean isHidden = user.getHiddenLeagueIdsSafe().contains(league.getId());
        boolean hasPlayedInLeague = playedLeagueIds.contains(league.getId());
        boolean canLeave = !isOwner && (isMember || isWatched) && !hasPlayedInLeague;
        boolean canDelete = canManage
                && seasons.stream().allMatch(s -> "FINISHED".equalsIgnoreCase(s.getStatus()) && !seasonIdsWithMatches.contains(s.getId()));

        String exposedShareCode = (League.VISIBILITY_PUBLIC.equals(league.getEffectiveVisibility()) || canManage)
                ? league.getShareCode()
                : null;

        int totalSeasonsCount = seasons.size();
        int activeSeasonsCount = (int) seasons.stream()
                .filter(s -> !"FINISHED".equalsIgnoreCase(s.getStatus()))
                .count();
        LimitsProperties.PlanLimits planLimits = limitsProperties.forPlan(ownerPlan);

        return new LeagueViewResponse(
                league.getId(),
                league.getName(),
                league.getStatus(),
                league.getDescription(),
                league.getType(),
                league.getLogoUrl(),
                league.getOwnerId(),
                league.getEffectiveVisibility(),
                exposedShareCode,
                isWatched,
                isOwner,
                isMember,
                isEditor,
                canManage,
                canDelete,
                league.getCreatedAt(),
                effectiveLastMatchAt,
                league.getEffectiveSportType().name(),
                league.getEffectiveSportType().getMaxPlayersPerSide(),
                activeSeasonsCount,
                totalSeasonsCount,
                league.getEffectiveSportType().isPlayerEloEnabled(),
                league.getRosterPlayerIdsSafe().size(),
                planLimits.maxLeagueRoster(),
                planLimits.maxSeasonsPerLeague(),
                planLimits.maxEditorsPerSeason(),
                planLimits.maxMatchesPerDay(),
                todayMatchesCount,
                isHidden,
                canLeave
        );
    }

    private void clearPlayersAndStatsCaches() {
        for (String name : List.of("playersCache", "seasonById", "seasonByCode", "leagueIdBySeason", "matchesBySeason", "leagueMatchNumbers", "liveResponse", "stats", "teamStats", "leagueTeamAliases", "leagueGlobalTable","playerProfileStats")) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) cache.clear();
        }
    }
}