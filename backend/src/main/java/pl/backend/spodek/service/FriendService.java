package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.SocialDtos.*;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.FriendshipRepository;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class FriendService {

    private final FriendshipRepository friendshipRepository;
    private final UserRepository userRepository;
    private final PlayerRepository playerRepository;
    private final LeagueRepository leagueRepository;
    private final MatchRepository matchRepository;
    private final LeagueAccessService accessService;
    private final NotificationService notificationService;

    public FriendsOverviewResponse getOverview() {
        AppUser me = accessService.getCurrentUser();
        String myId = me.getId();

        List<Friendship> relations = friendshipRepository.findByRequesterIdOrRecipientId(myId, myId);
        Set<String> relatedUserIds = new HashSet<>();
        for (Friendship f : relations) {
            relatedUserIds.add(f.getRequesterId());
            relatedUserIds.add(f.getRecipientId());
        }
        relatedUserIds.remove(myId);

        Map<String, AppUser> usersMap = userRepository.findAllById(relatedUserIds).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> u));
        Map<String, List<FriendPlayerBadge>> playersByUser = loadPlayersByUserIds(relatedUserIds);

        List<FriendUserSummary> friends = new ArrayList<>();
        List<FriendUserSummary> incoming = new ArrayList<>();
        List<FriendUserSummary> outgoing = new ArrayList<>();

        for (Friendship f : relations) {
            boolean isIncoming = myId.equals(f.getRecipientId());
            String otherId = isIncoming ? f.getRequesterId() : f.getRecipientId();
            AppUser otherUser = usersMap.get(otherId);
            if (otherUser == null) continue;

            FriendUserSummary summary = new FriendUserSummary(
                    f.getId(),
                    otherId,
                    otherUser.getName(),
                    otherUser.getAvatarUrl(),
                    f.getStatus(),
                    isIncoming,
                    Friendship.STATUS_ACCEPTED.equals(f.getStatus()) ? f.getAcceptedAt() : f.getCreatedAt(),
                    playersByUser.getOrDefault(otherId, List.of())
            );

            if (Friendship.STATUS_ACCEPTED.equals(f.getStatus())) {
                friends.add(summary);
            } else if (isIncoming) {
                incoming.add(summary);
            } else {
                outgoing.add(summary);
            }
        }

        Comparator<FriendUserSummary> byName = Comparator.comparing(FriendUserSummary::userName, String.CASE_INSENSITIVE_ORDER);
        friends.sort(byName);
        incoming.sort(Comparator.comparing(FriendUserSummary::since, Comparator.nullsLast(Comparator.reverseOrder())));
        outgoing.sort(Comparator.comparing(FriendUserSummary::since, Comparator.nullsLast(Comparator.reverseOrder())));

        List<FriendCandidateDto> suggestions = buildLeagueSuggestions(me, relatedUserIds);
        return new FriendsOverviewResponse(friends, incoming, outgoing, suggestions);
    }

    public List<FriendCandidateDto> searchCandidates(String rawQuery) {
        AppUser me = accessService.getCurrentUser();
        String query = rawQuery != null ? rawQuery.trim().toLowerCase(Locale.ROOT) : "";
        if (query.length() < 2) {
            return List.of();
        }
        if (query.length() > 60) {
            query = query.substring(0, 60);
        }

        Set<String> excludedIds = new HashSet<>();
        excludedIds.add(me.getId());
        for (Friendship f : friendshipRepository.findByRequesterIdOrRecipientId(me.getId(), me.getId())) {
            excludedIds.add(f.getRequesterId());
            excludedIds.add(f.getRecipientId());
        }

        Set<String> matchedUserIds = new LinkedHashSet<>();
        for (Player p : playerRepository.findTop20ByAliasNormalizedContainingAndUserIdIsNotNull(query)) {
            if (p.getUserId() == null || p.getUserId().isBlank() || excludedIds.contains(p.getUserId())) {
                continue;
            }
            matchedUserIds.add(p.getUserId());
        }

        for (AppUser u : userRepository.findTop20ByNameContainingIgnoreCase(query)) {
            if (excludedIds.contains(u.getId())) {
                continue;
            }
            matchedUserIds.add(u.getId());
        }

        if (matchedUserIds.isEmpty()) {
            return List.of();
        }

        List<String> topIds = matchedUserIds.stream().limit(20).toList();
        Map<String, AppUser> usersMap = userRepository.findAllById(topIds).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> u));
        Map<String, List<FriendPlayerBadge>> playersByUser = loadPlayersByUserIds(new HashSet<>(topIds));

        return topIds.stream()
                .map(usersMap::get)
                .filter(u -> u != null && !u.isAdmin())
                .map(u -> new FriendCandidateDto(
                        u.getId(),
                        u.getName(),
                        u.getAvatarUrl(),
                        playersByUser.getOrDefault(u.getId(), List.of()),
                        List.of()
                ))
                .sorted(Comparator.comparing(FriendCandidateDto::userName, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public FriendUserSummary sendRequest(SendFriendRequestBody body) {
        AppUser me = accessService.getCurrentUser();
        String targetUserId = resolveTargetUserId(body);

        if (me.getId().equals(targetUserId)) {
            throw new IllegalArgumentException("Nie możesz zaprosić samego siebie do znajomych.");
        }

        AppUser targetUser = userRepository.findById(targetUserId)
                .orElseThrow(() -> new NoSuchElementException("Docelowy użytkownik nie istnieje."));

        if (targetUser.isAdmin()) {
            throw new IllegalArgumentException("Nie można zaprosić administratora do znajomych.");
        }

        String pairKey = Friendship.buildPairKey(me.getId(), targetUserId);
        Optional<Friendship> existingOpt = friendshipRepository.findByPairKey(pairKey);

        if (existingOpt.isPresent()) {
            Friendship existing = existingOpt.get();
            if (Friendship.STATUS_ACCEPTED.equals(existing.getStatus())) {
                throw new IllegalStateException("Jesteście już znajomymi.");
            }
            if (me.getId().equals(existing.getRequesterId())) {
                throw new IllegalStateException("Zaproszenie do tego użytkownika zostało już wysłane.");
            }
            // Druga strona wysłała nam zaproszenie wcześniej — akceptujemy automatycznie!
            return acceptExistingFriendship(existing, me, targetUser);
        }

        Friendship saved = friendshipRepository.save(Friendship.builder()
                .requesterId(me.getId())
                .recipientId(targetUserId)
                .pairKey(pairKey)
                .status(Friendship.STATUS_PENDING)
                .build());

        notificationService.createAndPush(
                targetUserId,
                AppNotification.TYPE_FRIEND_INVITE,
                "👋 Nowe zaproszenie do znajomych",
                me.getName() + " wysłał(a) Ci zaproszenie do znajomych.",
                null,
                null,
                "/friends"
        );

        Map<String, List<FriendPlayerBadge>> players = loadPlayersByUserIds(Set.of(targetUserId));
        return new FriendUserSummary(
                saved.getId(),
                targetUserId,
                targetUser.getName(),
                targetUser.getAvatarUrl(),
                saved.getStatus(),
                false,
                saved.getCreatedAt(),
                players.getOrDefault(targetUserId, List.of())
        );
    }

    public FriendUserSummary acceptRequest(String friendshipId) {
        AppUser me = accessService.getCurrentUser();
        Friendship friendship = friendshipRepository.findById(friendshipId)
                .orElseThrow(() -> new NoSuchElementException("Zaproszenie nie istnieje"));

        if (!me.getId().equals(friendship.getRecipientId())) {
            throw new AccessDeniedException("Tylko odbiorca może zaakceptować zaproszenie");
        }
        if (Friendship.STATUS_ACCEPTED.equals(friendship.getStatus())) {
            throw new IllegalStateException("To zaproszenie zostało już zaakceptowane.");
        }

        AppUser requester = userRepository.findById(friendship.getRequesterId())
                .orElseThrow(() -> new NoSuchElementException("Użytkownik zapraszający nie istnieje"));

        return acceptExistingFriendship(friendship, me, requester);
    }

    public void removeOrDecline(String friendshipId) {
        AppUser me = accessService.getCurrentUser();
        Friendship friendship = friendshipRepository.findById(friendshipId)
                .orElseThrow(() -> new NoSuchElementException("Relacja nie istnieje"));

        if (!me.getId().equals(friendship.getRequesterId()) && !me.getId().equals(friendship.getRecipientId())) {
            throw new AccessDeniedException("Brak uprawnień do usunięcia tej relacji");
        }
        friendshipRepository.delete(friendship);
    }

    public Map<String, Friendship> getFriendshipByOtherUser(String myUserId) {
        Map<String, Friendship> map = new HashMap<>();
        for (Friendship f : friendshipRepository.findByRequesterIdOrRecipientId(myUserId, myUserId)) {
            String otherId = myUserId.equals(f.getRequesterId()) ? f.getRecipientId() : f.getRequesterId();
            map.put(otherId, f);
        }
        return map;
    }

    private FriendUserSummary acceptExistingFriendship(Friendship friendship, AppUser accepter, AppUser otherUser) {
        friendship.setStatus(Friendship.STATUS_ACCEPTED);
        friendship.setAcceptedAt(LocalDateTime.now());
        Friendship saved = friendshipRepository.save(friendship);

        notificationService.createAndPush(
                otherUser.getId(),
                AppNotification.TYPE_FRIEND_ACCEPTED,
                "🤝 Zaproszenie zaakceptowane",
                accepter.getName() + " zaakceptował(a) Twoje zaproszenie do znajomych.",
                null,
                null,
                "/friends"
        );

        Map<String, List<FriendPlayerBadge>> players = loadPlayersByUserIds(Set.of(otherUser.getId()));
        return new FriendUserSummary(
                saved.getId(),
                otherUser.getId(),
                otherUser.getName(),
                otherUser.getAvatarUrl(),
                saved.getStatus(),
                true,
                saved.getAcceptedAt(),
                players.getOrDefault(otherUser.getId(), List.of())
        );
    }

    private String resolveTargetUserId(SendFriendRequestBody body) {
        if (body == null) {
            throw new IllegalArgumentException("Brak danych odbiorcy zaproszenia.");
        }
        if (body.targetUserId() != null && !body.targetUserId().isBlank()) {
            return body.targetUserId().trim();
        }
        if (body.targetPlayerId() != null && !body.targetPlayerId().isBlank()) {
            Player player = playerRepository.findById(body.targetPlayerId().trim())
                    .orElseThrow(() -> new NoSuchElementException("Wybrany gracz nie istnieje"));
            if (player.getUserId() == null || player.getUserId().isBlank()) {
                throw new IllegalArgumentException("Ten gracz nie ma jeszcze podpiętego konta użytkownika.");
            }
            return player.getUserId();
        }
        throw new IllegalArgumentException("Wskaż użytkownika lub gracza do zaproszenia.");
    }

    private List<FriendCandidateDto> buildLeagueSuggestions(AppUser me, Set<String> excludedOtherIds) {
        Set<String> myLeagueIds = new LinkedHashSet<>(accessService.getMemberLeagueIds(me.getId()));
        myLeagueIds.addAll(accessService.getEditorLeagueIds(me.getId()));
        myLeagueIds.addAll(me.getWatchedLeagueIdsSafe());
        leagueRepository.findByOwnerId(me.getId()).forEach(l -> myLeagueIds.add(l.getId()));

        if (myLeagueIds.isEmpty()) {
            return List.of();
        }

        Map<String, League> leaguesById = leagueRepository.findAllById(myLeagueIds).stream()
                .collect(Collectors.toMap(League::getId, l -> l));

        Map<String, List<Match>> matchesByLeague = new LinkedHashMap<>();
        Set<String> involvedPlayerIds = new HashSet<>();
        for (String leagueId : myLeagueIds) {
            if (!leaguesById.containsKey(leagueId)) continue;
            List<Match> matches = matchRepository.findByLeagueIdAndFinished(leagueId, true);
            matchesByLeague.put(leagueId, matches);
            for (Match m : matches) {
                collectPlayerIdsFromSide(m.getHomeSide(), involvedPlayerIds);
                collectPlayerIdsFromSide(m.getAwaySide(), involvedPlayerIds);
            }
        }

        Map<String, Player> playersById = involvedPlayerIds.isEmpty()
                ? Map.of()
                : playerRepository.findAllById(involvedPlayerIds).stream()
                        .collect(Collectors.toMap(Player::getId, p -> p));

        Map<String, Set<String>> sharedLeagueNamesByUser = new LinkedHashMap<>();

        for (String leagueId : myLeagueIds) {
            League league = leaguesById.get(leagueId);
            if (league == null) continue;
            List<Match> matches = matchesByLeague.getOrDefault(leagueId, List.of());
            for (Match m : matches) {
                collectUsersFromSide(m.getHomeSide(), playersById, me.getId(), excludedOtherIds, league.getName(), sharedLeagueNamesByUser);
                collectUsersFromSide(m.getAwaySide(), playersById, me.getId(), excludedOtherIds, league.getName(), sharedLeagueNamesByUser);
            }
            if (league.getOwnerId() != null && !league.getOwnerId().equals(me.getId()) && !excludedOtherIds.contains(league.getOwnerId())) {
                sharedLeagueNamesByUser.computeIfAbsent(league.getOwnerId(), k -> new LinkedHashSet<>()).add(league.getName());
            }
        }

        if (sharedLeagueNamesByUser.isEmpty()) {
            return List.of();
        }

        Set<String> candidateUserIds = sharedLeagueNamesByUser.keySet();
        Map<String, AppUser> candidateUsers = userRepository.findAllById(candidateUserIds).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> u));
        Map<String, List<FriendPlayerBadge>> playersByUser = loadPlayersByUserIds(candidateUserIds);

        return candidateUserIds.stream()
                .map(uId -> {
                    AppUser u = candidateUsers.get(uId);
                    if (u == null || u.isAdmin()) return null;
                    return new FriendCandidateDto(
                            u.getId(),
                            u.getName(),
                            u.getAvatarUrl(),
                            playersByUser.getOrDefault(u.getId(), List.of()),
                            List.copyOf(sharedLeagueNamesByUser.getOrDefault(uId, Set.of()))
                    );
                })
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing(FriendCandidateDto::userName, String.CASE_INSENSITIVE_ORDER))
                .limit(20)
                .toList();
    }

    private void collectPlayerIdsFromSide(Match.MatchSide side, Set<String> targetPlayerIds) {
        if (side == null || side.getPlayers() == null) return;
        for (Match.PlayerStats ps : side.getPlayers()) {
            if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                targetPlayerIds.add(ps.getPlayerId());
            }
        }
    }

    private void collectUsersFromSide(
            Match.MatchSide side,
            Map<String, Player> allPlayersById,
            String myId,
            Set<String> excludedIds,
            String leagueName,
            Map<String, Set<String>> targetMap
    ) {
        if (side == null || side.getPlayers() == null) return;
        for (Match.PlayerStats ps : side.getPlayers()) {
            Player p = allPlayersById.get(ps.getPlayerId());
            if (p == null || p.getUserId() == null || p.getUserId().isBlank()) continue;
            if (myId.equals(p.getUserId()) || excludedIds.contains(p.getUserId())) continue;
            targetMap.computeIfAbsent(p.getUserId(), k -> new LinkedHashSet<>()).add(leagueName);
        }
    }

    private Map<String, List<FriendPlayerBadge>> loadPlayersByUserIds(Set<String> userIds) {
        if (userIds == null || userIds.isEmpty()) return Map.of();
        Map<String, List<FriendPlayerBadge>> map = new HashMap<>();
        for (Player p : playerRepository.findByUserIdIn(userIds)) {
            if (p.getUserId() != null) {
                map.computeIfAbsent(p.getUserId(), k -> new ArrayList<>())
                        .add(new FriendPlayerBadge(p.getId(), p.getAlias(), p.getImageUrl()));
            }
        }
        return map;
    }
}
