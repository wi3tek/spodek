package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.dto.GuestDtos.GuestListResponse;
import pl.backend.spodek.dto.GuestDtos.ManagedGuestResponse;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Friendship;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.FriendshipRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.Comparator;
import java.util.List;
import java.util.NoSuchElementException;

@Slf4j
@Service
@RequiredArgsConstructor
public class GuestManagementService {

    private final PlayerRepository playerRepository;
    private final MatchRepository matchRepository;
    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;
    private final LeagueAccessService accessService;
    private final NotificationService notificationService;
    private final PlayerLinkService playerLinkService;
    private final LimitsProperties limitsProperties;

    public long countManaged(String userId) {
        return playerRepository.countByManagedByUserIdAndUserIdIsNull(userId);
    }

    /** Liczy wyłącznie gości utworzonych ręcznie (odziedziczeni po usunięciu konta nie zużywają limitu). */
    public long countManagedNonInherited(String userId) {
        return playerRepository.findByManagedByUserIdAndUserIdIsNull(userId).stream()
                .filter(p -> !p.isInheritedGuest())
                .count();
    }

    public long countInherited(String userId) {
        return playerRepository.findByManagedByUserIdAndUserIdIsNull(userId).stream()
                .filter(Player::isInheritedGuest)
                .count();
    }

    public boolean isUnlimitedGuests(AppUser user) {
        return accessService.isAdmin(user);
    }

    public int resolveMaxManagedGuests(AppUser user) {
        if (isUnlimitedGuests(user)) {
            return 0;
        }
        if (AppUser.PLAN_PRO.equals(user.getEffectivePlan())) {
            return limitsProperties.getProMaxGuests();
        }
        return limitsProperties.getFreeMaxGuests();
    }

    /** Limit dotyczy wyłącznie tworzenia nowych gości i przyjmowania transferów nieodziedziczonych; ADMIN bez limitu. */
    public void assertCanManageMore(AppUser user) {
        if (isUnlimitedGuests(user)) {
            return;
        }
        int maxGuests = resolveMaxManagedGuests(user);
        if (countManagedNonInherited(user.getId()) >= maxGuests) {
            String plan = user.getEffectivePlan();
            String hint = AppUser.PLAN_PRO.equals(plan)
                    ? "Przekaż opiekę nad częścią gości."
                    : "Przejdź na PRO lub przekaż opiekę nad częścią gości.";
            throw new IllegalStateException("Osiągnięto limit " + maxGuests
                    + " zarządzanych gości w planie " + plan + ". " + hint);
        }
    }

    public List<ManagedGuestResponse> listManaged() {
        AppUser currentUser = accessService.getCurrentUser();
        return playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUser.getId()).stream()
                .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                .map(this::toResponse)
                .toList();
    }

    public GuestListResponse getManagedOverview() {
        AppUser currentUser = accessService.getCurrentUser();
        List<ManagedGuestResponse> guests = playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUser.getId()).stream()
                .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                .map(this::toResponse)
                .toList();
        long managedCount = guests.stream().filter(g -> !g.inheritedGuest()).count();
        long inheritedCount = guests.stream().filter(ManagedGuestResponse::inheritedGuest).count();
        return new GuestListResponse(
                resolveMaxManagedGuests(currentUser),
                managedCount,
                inheritedCount,
                isUnlimitedGuests(currentUser),
                guests
        );
    }

    /** Goście znajomego (tylko dla potwierdzonej znajomości) - źródło dla prośby PULL. */
    public List<ManagedGuestResponse> listFriendGuests(String friendUserId) {
        AppUser me = accessService.getCurrentUser();
        boolean friends = friendshipRepository.findByPairKey(Friendship.buildPairKey(me.getId(), friendUserId))
                .map(f -> Friendship.STATUS_ACCEPTED.equals(f.getStatus()))
                .orElse(false);
        if (!friends) {
            throw new AccessDeniedException("Goście są widoczni tylko dla znajomych");
        }
        return playerRepository.findByManagedByUserIdAndUserIdIsNull(friendUserId).stream()
                .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                .map(this::toResponse)
                .toList();
    }

    public List<ManagedGuestResponse> listOrphans() {
        return playerRepository.findByUserIdIsNull().stream()
                .filter(p -> p.getManagedByUserId() == null || p.getManagedByUserId().isBlank())
                .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                .map(this::toResponse)
                .toList();
    }

    public ManagedGuestResponse transferManagement(String playerId, String toUserId) {
        AppUser currentUser = accessService.getCurrentUser();
        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));

        if (player.getUserId() != null && !player.getUserId().isBlank()) {
            throw new IllegalStateException("Opiekę można przekazać wyłącznie dla gościa bez konta.");
        }
        boolean isAdmin = accessService.isAdmin(currentUser);
        if (!isAdmin && !currentUser.getId().equals(player.getManagedByUserId())) {
            throw new AccessDeniedException("Tylko aktualny opiekun może przekazać opiekę nad gościem");
        }
        if (toUserId.equals(player.getManagedByUserId())) {
            throw new IllegalArgumentException("Ten użytkownik jest już opiekunem tego gościa.");
        }

        AppUser target = userRepository.findById(toUserId)
                .orElseThrow(() -> new NoSuchElementException("Użytkownik docelowy nie istnieje"));
        if (!isAdmin) {
            boolean friends = friendshipRepository.findByPairKey(Friendship.buildPairKey(currentUser.getId(), target.getId()))
                    .map(f -> Friendship.STATUS_ACCEPTED.equals(f.getStatus()))
                    .orElse(false);
            if (!friends) {
                throw new AccessDeniedException("Opiekę można przekazać tylko znajomemu");
            }
            if (!player.isInheritedGuest()) {
                assertCanManageMore(target);
            }
        }

        player.setPreviousManagedByUserId(player.getManagedByUserId());
        player.setManagedByUserId(target.getId());
        Player saved = playerRepository.save(player);
        playerLinkService.evictCaches();

        notificationService.createAndPush(
                target.getId(),
                AppNotification.TYPE_PLAYER_TRANSFER,
                "Przekazano Ci opiekę nad graczem",
                currentUser.getName() + " przekazał(a) Ci opiekę nad graczem " + saved.getAlias() + ".",
                null,
                null,
                "/profile"
        );
        return toResponse(saved);
    }

    /** Akcja administratora: przypisanie opiekuna osieroconemu gościowi (bez limitu planu). */
    public ManagedGuestResponse reassignManager(String playerId, String newManagerId) {
        Player player = playerRepository.findById(playerId)
                .orElseThrow(() -> new NoSuchElementException("Gracz nie istnieje"));
        if (player.getUserId() != null && !player.getUserId().isBlank()) {
            throw new IllegalStateException("Gracz jest powiązany z kontem - nie ma opiekuna.");
        }
        AppUser newManager = userRepository.findById(newManagerId)
                .orElseThrow(() -> new NoSuchElementException("Użytkownik nie istnieje"));
        player.setPreviousManagedByUserId(player.getManagedByUserId());
        player.setManagedByUserId(newManager.getId());
        player.setInheritedGuest(true);
        Player saved = playerRepository.save(player);
        playerLinkService.evictCaches();
        return toResponse(saved);
    }

    private ManagedGuestResponse toResponse(Player p) {
        return new ManagedGuestResponse(
                p.getId(),
                p.getAlias(),
                p.getImageUrl(),
                matchRepository.countByPlayerInvolvement(p.getId()),
                p.getManagedByUserId(),
                p.isInheritedGuest(),
                p.getCreatedAt()
        );
    }
}
