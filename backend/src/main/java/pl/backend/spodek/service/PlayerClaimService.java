package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.ClaimDtos;
import pl.backend.spodek.dto.ClaimDtos.ClaimResponse;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.LeaguePlayerAlias;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerClaimRequest;
import pl.backend.spodek.repository.FriendshipRepository;
import pl.backend.spodek.repository.LeaguePlayerAliasRepository;
import pl.backend.spodek.repository.PlayerClaimRequestRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.PlayerMergeService.MergeDecision;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/** Przejmowanie profili gości przez konta (PUSH/PULL) oraz cofanie przejęcia w oknie 7 dni. */
@Slf4j
@Service
@RequiredArgsConstructor
public class PlayerClaimService {

    private static final List<String> ACTIVE_STATUSES = List.of(
            PlayerClaimRequest.STATUS_PENDING, PlayerClaimRequest.STATUS_BLOCKED, PlayerClaimRequest.STATUS_MERGING);
    private static final String LINK = "/profile";

    private final PlayerClaimRequestRepository claimRepository;
    private final PlayerRepository playerRepository;
    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;
    private final LeaguePlayerAliasRepository leaguePlayerAliasRepository;
    private final LeagueAccessService accessService;
    private final PlayerMergeService mergeService;
    private final PlayerLinkService playerLinkService;
    private final GuestManagementService guestManagementService;
    private final NotificationService notificationService;

    /** Opiekun zaprasza znajomego do przejęcia gościa (akceptuje znajomy). */
    public ClaimResponse requestPush(String playerId, String friendUserId, String chosenAlias) {
        AppUser me = accessService.getCurrentUser();
        Player guest = loadGuest(playerId);
        if (!me.getId().equals(guest.getManagedByUserId())) {
            throw new AccessDeniedException("Tylko opiekun gościa może zaprosić do przejęcia profilu");
        }
        if (me.getId().equals(friendUserId)) {
            throw new IllegalArgumentException("Nie możesz zaprosić samego siebie.");
        }
        AppUser claimant = userRepository.findById(friendUserId)
                .orElseThrow(() -> new NoSuchElementException("Użytkownik nie istnieje"));
        assertFriends(me.getId(), claimant.getId());

        PlayerClaimRequest saved = createRequest(guest, PlayerClaimRequest.DIRECTION_PUSH, me.getId(), claimant.getId(), chosenAlias);
        notify(claimant.getId(), AppNotification.TYPE_PLAYER_CLAIM_REQUEST,
                "🪪 Czas wyjść z szafy — przejmij profil",
                me.getName() + " zaprasza Cię do przejęcia profilu gracza " + guest.getAlias()
                        + ".");
        return toResponse(saved);
    }

    /** Znajomy prosi opiekuna o oddanie gościa (akceptuje opiekun). */
    public ClaimResponse requestPull(String playerId, String chosenAlias) {
        AppUser me = accessService.getCurrentUser();
        Player guest = loadGuest(playerId);
        String managerId = guest.getManagedByUserId();
        if (managerId == null || managerId.isBlank()) {
            throw new IllegalStateException("Ten gość nie ma opiekuna - skontaktuj się z administratorem.");
        }
        if (managerId.equals(me.getId())) {
            throw new IllegalStateException("Sam zarządzasz tym gościem - wyślij zaproszenie znajomemu.");
        }
        assertFriends(me.getId(), managerId);

        PlayerClaimRequest saved = createRequest(guest, PlayerClaimRequest.DIRECTION_PULL, managerId, me.getId(), chosenAlias);
        notify(managerId, AppNotification.TYPE_PLAYER_CLAIM_REQUEST,
                "Prośba o przejęcie profilu",
                me.getName() + " prosi o przejęcie profilu gracza " + guest.getAlias() + ".");
        return toResponse(saved);
    }

    /** Akceptacja przez odbiorcę prośby (PUSH: claimant, PULL: opiekun); wznawia też przerwane scalanie (MERGING). */
    public ClaimResponse accept(String requestId, String chosenAlias) {
        AppUser me = accessService.getCurrentUser();
        PlayerClaimRequest req = load(requestId);
        failIfExpired(req);

        String receiver = receiverOf(req);
        if (!me.getId().equals(receiver)) {
            throw new AccessDeniedException("Tę prośbę może zaakceptować tylko jej adresat");
        }

        if (PlayerClaimRequest.STATUS_MERGING.equals(req.getStatus())) {
            return finish(req, me.getId());
        }
        if (!PlayerClaimRequest.STATUS_PENDING.equals(req.getStatus())) {
            throw new IllegalStateException("Prośba nie oczekuje na akceptację (status: " + req.getStatus() + ").");
        }

        Player guest = loadActiveGuest(req);
        String alias = chosenAlias != null && !chosenAlias.isBlank() ? chosenAlias.trim() : req.getChosenAlias();
        MergeDecision decision = mergeService.decide(guest, req.getClaimantUserId(), alias);
        req.setChosenAlias(alias);

        if (decision.blocked()) {
            req.setStatus(PlayerClaimRequest.STATUS_BLOCKED);
            req.setPlayerBId(decision.playerBId());
            claimRepository.save(req);
            notify(req.getClaimantUserId(), AppNotification.TYPE_PLAYER_CLAIM_REQUEST,
                    "Profile mają wspólne mecze",
                    "Nie można scalić profilu " + guest.getAlias() + " z Twoim dotychczasowym - wystąpili razem w meczu. "
                            + "Wybierz zamianę profilu albo odrzuć prośbę.");
            return toResponse(req);
        }
        begin(req, decision);
        return finish(req, me.getId());
    }

    /** Gałąź 5: użytkownik wybiera zamianę profilu (dotychczasowy staje się gościem, gość przejmuje konto). */
    public ClaimResponse swap(String requestId) {
        return swap(requestId, null);
    }

    public ClaimResponse swap(String requestId, String chosenAlias) {
        AppUser me = accessService.getCurrentUser();
        PlayerClaimRequest req = load(requestId);
        failIfExpired(req);
        if (!me.getId().equals(req.getClaimantUserId())) {
            throw new AccessDeniedException("Zamianę profilu może wybrać tylko przejmujący konto");
        }
        if (!PlayerClaimRequest.STATUS_BLOCKED.equals(req.getStatus())) {
            throw new IllegalStateException("Zamiana profilu dotyczy tylko zablokowanych próśb (status: " + req.getStatus() + ").");
        }

        Player guest = loadActiveGuest(req);
        String alias = chosenAlias != null && !chosenAlias.isBlank() ? chosenAlias.trim() : req.getChosenAlias();
        MergeDecision decision = mergeService.decideSwap(guest, req.getClaimantUserId(), alias);
        req.setChosenAlias(alias);
        begin(req, decision);
        return finish(req, me.getId());
    }

    public ClaimResponse reject(String requestId) {
        AppUser me = accessService.getCurrentUser();
        PlayerClaimRequest req = load(requestId);
        failIfExpired(req);

        boolean blocked = PlayerClaimRequest.STATUS_BLOCKED.equals(req.getStatus());
        if (!blocked && !PlayerClaimRequest.STATUS_PENDING.equals(req.getStatus())) {
            throw new IllegalStateException("Prośba nie oczekuje na decyzję (status: " + req.getStatus() + ").");
        }
        String allowed = blocked ? req.getClaimantUserId() : receiverOf(req);
        if (!me.getId().equals(allowed)) {
            throw new AccessDeniedException("Brak uprawnień do odrzucenia tej prośby");
        }

        close(req, PlayerClaimRequest.STATUS_REJECTED);
        notify(counterparty(req, me.getId()), AppNotification.TYPE_PLAYER_CLAIM_REJECTED,
                "Prośba o przejęcie profilu odrzucona",
                me.getName() + " odrzucił(a) prośbę o przejęcie profilu " + aliasOf(req.getPlayerId()) + ".");
        return toResponse(req);
    }

    public ClaimResponse cancel(String requestId) {
        AppUser me = accessService.getCurrentUser();
        PlayerClaimRequest req = load(requestId);
        failIfExpired(req);
        if (!PlayerClaimRequest.STATUS_PENDING.equals(req.getStatus())) {
            throw new IllegalStateException("Można anulować tylko oczekujące prośby (status: " + req.getStatus() + ").");
        }
        if (!me.getId().equals(initiatorOf(req))) {
            throw new AccessDeniedException("Prośbę może anulować tylko jej autor");
        }
        close(req, PlayerClaimRequest.STATUS_CANCELLED);
        return toResponse(req);
    }

    /** Aktywne prośby (PENDING/BLOCKED/MERGING) zalogowanego użytkownika - jako opiekuna i jako przejmującego. */
    public List<ClaimResponse> list() {
        AppUser me = accessService.getCurrentUser();
        Map<String, PlayerClaimRequest> unique = new LinkedHashMap<>();
        for (String status : ACTIVE_STATUSES) {
            claimRepository.findByClaimantUserIdAndStatus(me.getId(), status).forEach(r -> unique.put(r.getId(), r));
            claimRepository.findByManagerUserIdAndStatus(me.getId(), status).forEach(r -> unique.put(r.getId(), r));
        }
        List<PlayerClaimRequest> active = unique.values().stream()
                .filter(r -> !expireIfNeeded(r))
                .sorted(Comparator.comparing(PlayerClaimRequest::getCreatedAt,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
        return toResponses(active);
    }

    /** Przejęcia, które zalogowany użytkownik (były opiekun) może jeszcze cofnąć w oknie 7 dni. */
    public List<ClaimDtos.UndoableClaimResponse> listUndoable() {
        AppUser me = accessService.getCurrentUser();
        LocalDateTime now = LocalDateTime.now();
        return playerRepository.findByPreviousManagedByUserIdAndUserIdIsNotNull(me.getId()).stream()
                .filter(p -> p.getClaimedAt() != null
                        && p.getClaimedAt().plusDays(PlayerClaimRequest.VALIDITY_DAYS).isAfter(now))
                .sorted(Comparator.comparing(Player::getClaimedAt).reversed())
                .map(p -> new ClaimDtos.UndoableClaimResponse(
                        p.getId(),
                        p.getAlias(),
                        p.getUserId(),
                        userRepository.findById(p.getUserId()).map(AppUser::getName).orElse(null),
                        p.getClaimedAt(),
                        p.getClaimedAt().plusDays(PlayerClaimRequest.VALIDITY_DAYS)))
                .toList();
    }

    /** Cofnięcie przejęcia: były opiekun w oknie 7 dni od claimedAt albo ADMIN bez limitu czasu. */
    public void undo(String playerId) {
        AppUser me = accessService.getCurrentUser();
        boolean admin = accessService.isAdmin(me);
        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

        if (player.getUserId() == null || player.getUserId().isBlank() || player.getClaimedAt() == null) {
            throw new IllegalStateException("Ten profil nie ma przejęcia do cofnięcia (przejęcia ze scaleniem są nieodwracalne).");
        }
        String formerManager = player.getPreviousManagedByUserId();
        if (!admin) {
            if (formerManager == null || !formerManager.equals(me.getId())) {
                throw new AccessDeniedException("Przejęcie może cofnąć tylko były opiekun profilu");
            }
            if (player.getClaimedAt().plusDays(PlayerClaimRequest.VALIDITY_DAYS).isBefore(LocalDateTime.now())) {
                throw new AccessDeniedException("Okno cofania (" + PlayerClaimRequest.VALIDITY_DAYS
                        + " dni) minęło - skontaktuj się z administratorem");
            }
            guestManagementService.assertCanManageMore(me);
        }

        String claimantId = player.getUserId();
        Optional<PlayerClaimRequest> accepted = claimRepository
                .findFirstByPlayerIdAndStatusOrderByResolvedAtDesc(playerId, PlayerClaimRequest.STATUS_ACCEPTED);
        Player swapped = accepted
                .filter(r -> PlayerClaimRequest.RESOLUTION_SWAPPED.equals(r.getResolution()))
                .map(r -> loadSwappedProfile(r.getPlayerBId(), claimantId))
                .orElse(null);

        String managerId = formerManager != null && !formerManager.isBlank()
                ? formerManager
                : playerLinkService.resolveFallbackManager(playerId, claimantId);
        playerLinkService.unlinkToGuest(player, managerId);
        if (swapped != null) {
            playerLinkService.restoreOwner(swapped, claimantId);
        }
        accepted.ifPresent(r -> close(r, PlayerClaimRequest.STATUS_CANCELLED));

        notify(claimantId, AppNotification.TYPE_PLAYER_CLAIM_UNDONE,
                "Przejęcie profilu cofnięte",
                "Przejęcie profilu " + player.getAlias() + " zostało cofnięte przez dotychczasowego opiekuna lub administratora.");
        if (admin && managerId != null && !managerId.equals(me.getId())) {
            notify(managerId, AppNotification.TYPE_PLAYER_CLAIM_UNDONE,
                    "Profil wrócił pod Twoją opiekę",
                    "Administrator cofnął przejęcie profilu " + player.getAlias() + ".");
        }
    }

    private Player loadSwappedProfile(String playerBId, String claimantId) {
        Player b = playerBId == null ? null : playerRepository.findById(playerBId).orElse(null);
        if (b == null || (b.getUserId() != null && !b.getUserId().isBlank()) || !claimantId.equals(b.getPreviousUserId())) {
            throw new IllegalStateException("Nie można cofnąć zamiany - dotychczasowy profil konta zmienił stan. Skontaktuj się z administratorem.");
        }
        return b;
    }

    private void begin(PlayerClaimRequest req, MergeDecision decision) {
        req.setResolution(decision.resolution());
        req.setPlayerBId(decision.playerBId());
        req.setRecalcFrom(decision.recalcFrom().isEmpty() ? null : decision.recalcFrom());
        req.setStatus(PlayerClaimRequest.STATUS_MERGING);
        claimRepository.save(req);
    }

    private ClaimResponse finish(PlayerClaimRequest req, String actorId) {
        mergeService.execute(req.getResolution(), req.getPlayerId(), req.getPlayerBId(),
                req.getRecalcFrom(), req.getClaimantUserId(), req.getChosenAlias());
        ensureOnboardingCompleted(req.getClaimantUserId());

        close(req, PlayerClaimRequest.STATUS_ACCEPTED);
        claimRepository.findByPlayerIdAndStatus(req.getPlayerId(), PlayerClaimRequest.STATUS_PENDING)
                .forEach(other -> close(other, PlayerClaimRequest.STATUS_CANCELLED));

        notify(counterparty(req, actorId), AppNotification.TYPE_PLAYER_CLAIM_ACCEPTED,
                "Profil przejęty",
                "Przejęcie profilu zostało zakończone (" + formatResolution(req.getResolution()) + ").");
        return toResponse(req);
    }

    private String formatResolution(String resolution) {
        if (resolution == null) return "zakończono";
        return switch (resolution) {
            case PlayerClaimRequest.RESOLUTION_LINKED -> "profil powiązany z kontem";
            case PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY -> "pusty profil tymczasowy został usunięty";
            case PlayerClaimRequest.RESOLUTION_MERGED_DISJOINT -> "profile połączone bez nakładających się meczów";
            case PlayerClaimRequest.RESOLUTION_MERGED_RECALC -> "profile połączone z przeliczeniem historii";
            case PlayerClaimRequest.RESOLUTION_SWAPPED -> "zamiana profili na koncie";
            default -> resolution;
        };
    }

    private void close(PlayerClaimRequest req, String status) {
        req.setStatus(status);
        req.setResolvedAt(LocalDateTime.now());
        claimRepository.save(req);
    }

    private void ensureOnboardingCompleted(String userId) {
        userRepository.findById(userId).ifPresent(user -> {
            if (!user.isOnboardingDone() || user.hasLegacyPlayerRole()) {
                if (user.hasLegacyPlayerRole()) {
                    user.setRole(AppUser.ROLE_USER);
                }
                user.setOnboardingCompleted(true);
                userRepository.save(user);
                playerLinkService.evictCaches();
            }
        });
    }

    private PlayerClaimRequest createRequest(Player guest, String direction, String managerId, String claimantId, String chosenAlias) {
        for (PlayerClaimRequest existing : claimRepository
                .findByPlayerIdAndClaimantUserIdAndStatus(guest.getId(), claimantId, PlayerClaimRequest.STATUS_PENDING)) {
            if (!expireIfNeeded(existing)) {
                throw new IllegalStateException("Prośba o przejęcie tego profilu już oczekuje na decyzję.");
            }
        }
        PlayerClaimRequest req = new PlayerClaimRequest();
        req.setPlayerId(guest.getId());
        req.setDirection(direction);
        req.setManagerUserId(managerId);
        req.setClaimantUserId(claimantId);
        req.setStatus(PlayerClaimRequest.STATUS_PENDING);
        req.setChosenAlias(chosenAlias != null && !chosenAlias.isBlank() ? chosenAlias.trim() : null);
        req.setExpiresAt(LocalDateTime.now().plusDays(PlayerClaimRequest.VALIDITY_DAYS));
        return claimRepository.save(req);
    }

    private Player loadGuest(String playerId) {
        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));
        if (player.getUserId() != null && !player.getUserId().isBlank()) {
            throw new IllegalStateException("Ten profil jest już powiązany z kontem.");
        }
        return player;
    }

    /** Gość musi nadal istnieć, nie mieć konta i być pod opieką tego samego opiekuna co w chwili wysłania prośby. */
    private Player loadActiveGuest(PlayerClaimRequest req) {
        Player guest = playerRepository.findById(req.getPlayerId()).orElse(null);
        boolean valid = guest != null
                && (guest.getUserId() == null || guest.getUserId().isBlank())
                && req.getManagerUserId() != null
                && req.getManagerUserId().equals(guest.getManagedByUserId());
        if (!valid) {
            close(req, PlayerClaimRequest.STATUS_CANCELLED);
            throw new IllegalStateException("Prośba jest nieaktualna - profil zmienił opiekuna lub został już przejęty.");
        }
        return guest;
    }

    private PlayerClaimRequest load(String requestId) {
        return claimRepository.findById(requestId)
                .orElseThrow(() -> new NoSuchElementException("Prośba nie istnieje"));
    }

    private void failIfExpired(PlayerClaimRequest req) {
        if (expireIfNeeded(req)) {
            throw new IllegalStateException("Prośba wygasła (ważna " + PlayerClaimRequest.VALIDITY_DAYS + " dni).");
        }
    }

    private boolean expireIfNeeded(PlayerClaimRequest req) {
        if (PlayerClaimRequest.STATUS_EXPIRED.equals(req.getStatus())) {
            return true;
        }
        boolean open = PlayerClaimRequest.STATUS_PENDING.equals(req.getStatus())
                || PlayerClaimRequest.STATUS_BLOCKED.equals(req.getStatus());
        if (open && req.getExpiresAt() != null && req.getExpiresAt().isBefore(LocalDateTime.now())) {
            close(req, PlayerClaimRequest.STATUS_EXPIRED);
            return true;
        }
        return false;
    }

    private void assertFriends(String userA, String userB) {
        boolean friends = friendshipRepository.findByPairKey(Friendship.buildPairKey(userA, userB))
                .map(f -> Friendship.STATUS_ACCEPTED.equals(f.getStatus()))
                .orElse(false);
        if (!friends) {
            throw new AccessDeniedException("Prośbę można wysłać tylko do znajomego");
        }
    }

    private String initiatorOf(PlayerClaimRequest req) {
        return PlayerClaimRequest.DIRECTION_PUSH.equals(req.getDirection()) ? req.getManagerUserId() : req.getClaimantUserId();
    }

    private String receiverOf(PlayerClaimRequest req) {
        return PlayerClaimRequest.DIRECTION_PUSH.equals(req.getDirection()) ? req.getClaimantUserId() : req.getManagerUserId();
    }

    private String counterparty(PlayerClaimRequest req, String actorId) {
        return actorId.equals(req.getClaimantUserId()) ? req.getManagerUserId() : req.getClaimantUserId();
    }

    private String aliasOf(String playerId) {
        return playerRepository.findById(playerId).map(Player::getAlias).orElse("(usunięty)");
    }

    private void notify(String recipientId, String type, String title, String message) {
        notificationService.createAndPush(recipientId, type, title, message, null, null, LINK);
    }

    private ClaimResponse toResponse(PlayerClaimRequest req) {
        return toResponses(List.of(req)).get(0);
    }

    private List<ClaimResponse> toResponses(List<PlayerClaimRequest> requests) {
        if (requests.isEmpty()) {
            return List.of();
        }
        Set<String> playerIds = requests.stream().map(PlayerClaimRequest::getPlayerId).collect(Collectors.toSet());
        Set<String> userIds = requests.stream()
                .flatMap(r -> java.util.stream.Stream.of(r.getManagerUserId(), r.getClaimantUserId()))
                .filter(id -> id != null)
                .collect(Collectors.toSet());
        Map<String, String> aliases = playerRepository.findAllById(playerIds).stream()
                .collect(Collectors.toMap(Player::getId, p -> p.getAlias() != null ? p.getAlias() : "", (a, b) -> a));
        Map<String, String> names = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> u.getName() != null ? u.getName() : "", (a, b) -> a));

        Map<String, Map<String, String>> uniqueLeagueAliasesByPlayer = new LinkedHashMap<>();
        if (!playerIds.isEmpty()) {
            for (LeaguePlayerAlias lpa : leaguePlayerAliasRepository.findByPlayerIdIn(playerIds)) {
                if (lpa.getPlayerId() == null || lpa.getLeagueAlias() == null || lpa.getLeagueAlias().isBlank()) {
                    continue;
                }
                String trimmed = lpa.getLeagueAlias().trim();
                String baseAlias = aliases.getOrDefault(lpa.getPlayerId(), "");
                if (!baseAlias.isBlank() && trimmed.equalsIgnoreCase(baseAlias.trim())) {
                    continue;
                }
                uniqueLeagueAliasesByPlayer
                        .computeIfAbsent(lpa.getPlayerId(), ignored -> new LinkedHashMap<>())
                        .putIfAbsent(trimmed.toLowerCase(Locale.ROOT), trimmed);
            }
        }

        return requests.stream()
                .map(r -> {
                    String baseAlias = aliases.get(r.getPlayerId());
                    Map<String, String> leagueAliasMap = uniqueLeagueAliasesByPlayer.get(r.getPlayerId());
                    List<String> guestLeagueAliases = leagueAliasMap == null
                            ? List.of()
                            : new ArrayList<>(leagueAliasMap.values());
                    return new ClaimResponse(
                            r.getId(),
                            r.getPlayerId(),
                            baseAlias,
                            baseAlias,
                            guestLeagueAliases,
                            r.getPlayerBId(),
                            r.getDirection(),
                            r.getManagerUserId(),
                            names.get(r.getManagerUserId()),
                            r.getClaimantUserId(),
                            names.get(r.getClaimantUserId()),
                            r.getStatus(),
                            r.getResolution(),
                            r.getChosenAlias(),
                            r.getExpiresAt(),
                            r.getResolvedAt(),
                            r.getCreatedAt());
                })
                .toList();
    }
}
