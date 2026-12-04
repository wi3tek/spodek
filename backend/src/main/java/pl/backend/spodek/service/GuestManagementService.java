package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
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

    public static final int FREE_MAX_MANAGED_GUESTS = 10;

    private final PlayerRepository playerRepository;
    private final MatchRepository matchRepository;
    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;
    private final LeagueAccessService accessService;
    private final NotificationService notificationService;
    private final PlayerLinkService playerLinkService;

    public long countManaged(String userId) {
        return playerRepository.countByManagedByUserIdAndUserIdIsNull(userId);
    }

    /** Limit dotyczy wyłącznie tworzenia nowych gości i przyjmowania transferów; istniejący nadmiar nie jest usuwany. */
    public void assertCanManageMore(AppUser user) {
        if (accessService.isProOrAdmin(user)) {
            return;
        }
        if (countManaged(user.getId()) >= FREE_MAX_MANAGED_GUESTS) {
            throw new IllegalStateException("Osiągnięto limit " + FREE_MAX_MANAGED_GUESTS
                    + " zarządzanych gości w planie FREE. Przejdź na PRO lub przekaż opiekę nad częścią gości.");
        }
    }

    public List<ManagedGuestResponse> listManaged() {
        AppUser currentUser = accessService.getCurrentUser();
        return playerRepository.findByManagedByUserIdAndUserIdIsNull(currentUser.getId()).stream()
                .sorted(Comparator.comparing(p -> p.getAlias() != null ? p.getAlias().toLowerCase() : ""))
                .map(this::toResponse)
                .toList();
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
        boolean friends = friendshipRepository.findByPairKey(Friendship.buildPairKey(currentUser.getId(), target.getId()))
                .map(f -> Friendship.STATUS_ACCEPTED.equals(f.getStatus()))
                .orElse(false);
        if (!friends) {
            throw new AccessDeniedException("Opiekę można przekazać tylko znajomemu");
        }
        assertCanManageMore(target);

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
        Player saved = playerRepository.save(player);
        playerLinkService.evictCaches();
        return toResponse(saved);
    }

    private ManagedGuestResponse toResponse(Player p) {
        return new ManagedGuestResponse(
                p.getId(),
                p.getName(),
                p.getAlias(),
                p.getImageUrl(),
                matchRepository.countByPlayerInvolvement(p.getId()),
                p.getManagedByUserId(),
                p.getCreatedAt()
        );
    }
}
