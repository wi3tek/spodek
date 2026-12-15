package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.AdminUserDtos;
import pl.backend.spodek.dto.GuestDtos;
import pl.backend.spodek.dto.RestDtos;
import pl.backend.spodek.dto.SupportDtos;
import pl.backend.spodek.mapper.RestEntityMapper;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.service.AdminService;
import pl.backend.spodek.service.AppSettingsService;
import pl.backend.spodek.service.GuestManagementService;
import pl.backend.spodek.service.SupportService;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;
import java.util.stream.Collectors;
import org.bson.types.ObjectId;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AdminUserController {

    private final UserRepository userRepository;
    private final LeagueRepository leagueRepository;
    private final PlayerRepository playerRepository;
    private final SupportService supportService;
    private final GuestManagementService guestManagementService;
    private final AdminService adminService;
    private final AppSettingsService appSettingsService;
    private final RestEntityMapper mapper;

    @GetMapping("/users")
    public List<AdminUserDtos.UserSummaryResponse> getAllUsers() {
        List<AppUser> users = userRepository.findAll();

        Map<String, Long> ownedCounts = leagueRepository.findAll().stream()
                .filter(l -> l.getOwnerId() != null)
                .collect(Collectors.groupingBy(League::getOwnerId, Collectors.counting()));

        Map<String, List<AdminUserDtos.LinkedPlayerSummary>> linkedByUser = new HashMap<>();
        for (Player p : playerRepository.findAll()) {
            if (p.getUserId() != null && !p.getUserId().isBlank()) {
                linkedByUser.computeIfAbsent(p.getUserId(), ignored -> new ArrayList<>())
                        .add(new AdminUserDtos.LinkedPlayerSummary(p.getId(), p.getAlias()));
            }
        }

        return users.stream()
                .sorted(Comparator.comparing(AppUser::getEmail, String.CASE_INSENSITIVE_ORDER))
                .map(u -> toUserSummary(
                        u,
                        ownedCounts.getOrDefault(u.getId(), 0L),
                        linkedByUser.getOrDefault(u.getId(), List.of())
                ))
                .toList();
    }

    @PutMapping("/users/{userId}/access")
    public AdminUserDtos.UserSummaryResponse updateUserAccess(
            @PathVariable String userId,
            @Valid @RequestBody AdminUserDtos.UpdateUserAccessRequest request
    ) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("Użytkownik nie istnieje"));

        if (AppUser.ROLE_ADMIN.equals(user.getEffectiveRole())) {
            String nextPlan = AppUser.PLAN_PRO.equalsIgnoreCase(request.plan()) ? AppUser.PLAN_PRO : AppUser.PLAN_FREE;
            user.setPlan(nextPlan);
        } else {
            String nextRole = switch (request.role().trim().toUpperCase()) {
                case AppUser.ROLE_USER, "USER", "ROLE_PLAYER", "PLAYER" -> AppUser.ROLE_USER;
                default -> throw new IllegalArgumentException("Nieprawidłowa rola (dozwolone: ROLE_USER)");
            };
            String nextPlan = AppUser.PLAN_PRO.equalsIgnoreCase(request.plan()) ? AppUser.PLAN_PRO : AppUser.PLAN_FREE;
            user.setRole(nextRole);
            user.setPlan(nextPlan);
            user.setOnboardingCompleted(true);
        }

        AppUser saved = userRepository.save(user);
        supportService.evictUserDetailsCache(saved);

        List<AdminUserDtos.LinkedPlayerSummary> linked = playerRepository.findByUserId(saved.getId()).stream()
                .map(p -> new AdminUserDtos.LinkedPlayerSummary(
                        p.getId(),
                        p.getAlias()
                ))
                .toList();

        return toUserSummary(
                saved,
                leagueRepository.countByOwnerId(saved.getId()),
                linked
        );
    }

    private AdminUserDtos.UserSummaryResponse toUserSummary(
            AppUser user,
            long ownedLeaguesCount,
            List<AdminUserDtos.LinkedPlayerSummary> linkedPlayers
    ) {
        return new AdminUserDtos.UserSummaryResponse(
                user.getId(),
                user.getEmail(),
                user.getName(),
                user.getEffectiveRole(),
                user.getEffectivePlan(),
                user.isOnboardingDone(),
                user.getAvatarUrl(),
                resolveCreatedAt(user),
                ownedLeaguesCount,
                linkedPlayers
        );
    }

    private LocalDateTime resolveCreatedAt(AppUser user) {
        if (user.getCreatedAt() != null) {
            return user.getCreatedAt();
        }
        if (user.getId() != null && ObjectId.isValid(user.getId())) {
            return LocalDateTime.ofInstant(
                    new ObjectId(user.getId()).getDate().toInstant(),
                    ZoneId.systemDefault()
            );
        }
        return null;
    }

    @PostMapping("/users/link-player")
    public RestDtos.PlayerResponse linkUserToPlayer(@Valid @RequestBody AdminUserDtos.LinkPlayerRequest request) {
        Player linked = supportService.linkUserToPlayer(request.userId(), request.playerId());
        return adminService.toPlayerResponse(linked, mapper);
    }

    @GetMapping("/players/orphans")
    public List<AdminUserDtos.OrphanGuestResponse> getOrphanGuests() {
        List<GuestDtos.ManagedGuestResponse> orphans = guestManagementService.listOrphans();
        if (orphans.isEmpty()) {
            return List.of();
        }
        Map<String, Player> playersById = playerRepository.findAllById(
                orphans.stream().map(GuestDtos.ManagedGuestResponse::id).toList()
        ).stream().collect(Collectors.toMap(Player::getId, p -> p));

        return orphans.stream()
                .map(o -> {
                    Player p = playersById.get(o.id());
                    return new AdminUserDtos.OrphanGuestResponse(
                            o.id(),
                            o.alias(),
                            o.imageUrl(),
                            o.matchesCount(),
                            o.inheritedGuest(),
                            p != null ? p.getPreviousUserId() : null,
                            p != null ? p.getUnlinkedAt() : null,
                            o.createdAt()
                    );
                })
                .toList();
    }

    @PostMapping("/players/{id}/reassign-manager")
    public GuestDtos.ManagedGuestResponse reassignManager(
            @PathVariable String id,
            @Valid @RequestBody GuestDtos.ReassignManagerRequest request
    ) {
        return guestManagementService.reassignManager(id, request.newManagerId());
    }

    @DeleteMapping("/users/unlink-player/{playerId}")
    public void unlinkPlayer(@PathVariable String playerId, @RequestParam(required = false) String managerId) {
        supportService.unlinkPlayer(playerId, managerId);
    }

    @GetMapping("/support/threads")
    public List<SupportDtos.SupportThreadResponse> getAllSupportThreads() {
        return supportService.getAllThreadsForAdmin();
    }

    @PostMapping("/support/threads/{threadId}/reply")
    public SupportDtos.SupportThreadResponse replyToSupportThread(
            @PathVariable String threadId,
            @Valid @RequestBody SupportDtos.ReplyRequest request
    ) {
        return supportService.replyAsAdmin(threadId, request);
    }

    @PostMapping("/support/threads/{threadId}/link-resolve")
    public SupportDtos.SupportThreadResponse linkAndResolve(
            @PathVariable String threadId,
            @Valid @RequestBody SupportDtos.LinkAndResolveRequest request
    ) {
        return supportService.linkPlayerAndResolve(threadId, request);
    }

    @PostMapping("/support/threads/{threadId}/close")
    public SupportDtos.SupportThreadResponse closeThread(@PathVariable String threadId) {
        return supportService.closeThreadAsAdmin(threadId);
    }

    @GetMapping("/settings/team-shield")
    public AdminUserDtos.TeamShieldSettingsResponse getTeamShieldSettings() {
        return new AdminUserDtos.TeamShieldSettingsResponse(appSettingsService.isUseTeamShield());
    }

    @PutMapping("/settings/team-shield")
    public AdminUserDtos.TeamShieldSettingsResponse updateTeamShieldSettings(
            @RequestBody AdminUserDtos.UpdateTeamShieldRequest request
    ) {
        boolean updated = appSettingsService.updateUseTeamShield(request.useTeamShield());
        return new AdminUserDtos.TeamShieldSettingsResponse(updated);
    }

    @GetMapping("/settings/player-avatar-shape")
    public AdminUserDtos.PlayerAvatarShapeSettingsResponse getPlayerAvatarShapeSettings() {
        return new AdminUserDtos.PlayerAvatarShapeSettingsResponse(appSettingsService.getPlayerAvatarShape());
    }

    @PutMapping("/settings/player-avatar-shape")
    public AdminUserDtos.PlayerAvatarShapeSettingsResponse updatePlayerAvatarShapeSettings(
            @Valid @RequestBody AdminUserDtos.UpdatePlayerAvatarShapeRequest request
    ) {
        String updated = appSettingsService.updatePlayerAvatarShape(request.playerAvatarShape());
        return new AdminUserDtos.PlayerAvatarShapeSettingsResponse(updated);
    }
}
